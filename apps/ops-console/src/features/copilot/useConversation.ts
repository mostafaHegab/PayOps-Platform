import { useCallback, useEffect, useRef, useState } from 'react';
import { getErrorMessage } from '../../lib/api';
import {
  getConversation,
  isNotFound,
  listMessages,
  type Conversation,
  type Message,
  type Turn,
} from './api';

export interface ConversationState {
  /** The open conversation; null on a new chat, or before it has loaded. */
  conversation: Conversation | null;
  /** Oldest first, as shown. */
  messages: Message[];
  /** The first page is loading. */
  loading: boolean;
  /** An older page is loading. */
  loadingOlder: boolean;
  /** Older messages exist on the server. */
  hasOlder: boolean;
  /** No conversation with this id (deleted, or a wrong link). */
  notFound: boolean;
  error: string | null;
  /** Fetches the page before the oldest message shown. */
  loadOlder: () => void;
  /** Shows a saved turn: the first one of a new conversation, or the next one. */
  addTurn: (turn: Turn) => void;
  /** Shows a conversation's new details (a rename), if it is the open one. */
  updateConversation: (conversation: Conversation) => void;
}

interface State {
  /** The conversation this state belongs to (undefined: a new chat). */
  forId: string | undefined;
  conversation: Conversation | null;
  messages: Message[];
  olderCursor: string | null;
  loading: boolean;
  loadingOlder: boolean;
  notFound: boolean;
  error: string | null;
  /** Created on the new-chat page; the URL doesn't show its id yet. */
  justCreated: boolean;
}

function initial(id: string | undefined): State {
  return {
    forId: id,
    conversation: null,
    messages: [],
    olderCursor: null,
    // An existing conversation starts loading at once; a new chat has nothing to load.
    loading: id !== undefined,
    loadingOlder: false,
    notFound: false,
    error: null,
    justCreated: false,
  };
}

/**
 * One conversation's messages. The newest page first (the end of the chat); older pages on
 * request, as the user scrolls up. With no id (a new chat), it is empty and loads nothing.
 */
export function useConversation(id: string | undefined): ConversationState {
  const [state, setState] = useState<State>(() => initial(id));

  // Another conversation opened: start over, during render rather than in an effect, so the
  // old messages are never painted under the new id.
  //
  // Except right after a new conversation's first turn: addTurn sets forId to its id, then
  // the page navigates to it. react-router navigates in a transition, so React first renders
  // the addTurn update with the old URL (no id): that render must keep the turn, not reset.
  // Once the URL has the id, they match and the flag is cleared.
  let current = state;
  if (state.justCreated && id === undefined) {
    // waiting for the URL
  } else if (state.forId !== id) {
    current = initial(id);
    setState(current);
  } else if (state.justCreated) {
    current = { ...state, justCreated: false };
    setState(current);
  }

  const { forId, loading } = current;
  useEffect(() => {
    if (forId === undefined || !loading) {
      return;
    }
    // A response for a conversation the user has left is dropped (they clicked another).
    let active = true;
    Promise.all([getConversation(forId), listMessages(forId, null)])
      .then(([found, page]) => {
        if (!active) return;
        setState((s) => ({
          ...s,
          conversation: found,
          messages: [...page.items].reverse(),
          olderCursor: page.nextCursor,
          loading: false,
        }));
      })
      .catch((err: unknown) => {
        if (!active) return;
        const notFound = isNotFound(err);
        setState((s) => ({
          ...s,
          loading: false,
          notFound,
          error: notFound ? null : getErrorMessage(err),
        }));
      });
    return () => {
      active = false;
    };
  }, [forId, loading]);

  // A ref, not state: two triggers in the same render must not both start a fetch.
  const olderInFlight = useRef(false);
  const { olderCursor } = current;
  const loadOlder = useCallback(() => {
    if (forId === undefined || olderCursor === null || olderInFlight.current) {
      return;
    }
    olderInFlight.current = true;
    setState((s) => ({ ...s, loadingOlder: true }));
    listMessages(forId, olderCursor)
      .then((page) => {
        setState((s) =>
          s.forId !== forId
            ? s // the user opened another conversation meanwhile
            : {
                ...s,
                // The page is newest first; it goes before the oldest message shown.
                messages: [...[...page.items].reverse(), ...s.messages],
                olderCursor: page.nextCursor,
                loadingOlder: false,
              },
        );
      })
      .catch((err: unknown) => {
        setState((s) =>
          s.forId !== forId ? s : { ...s, loadingOlder: false, error: getErrorMessage(err) },
        );
      })
      .finally(() => {
        olderInFlight.current = false;
      });
  }, [forId, olderCursor]);

  const addTurn = useCallback((turn: Turn) => {
    setState((s) => ({
      ...s,
      forId: turn.conversation.id,
      conversation: turn.conversation,
      messages: [...s.messages, ...turn.messages],
      notFound: false,
      // The first turn of a conversation started on the new-chat page.
      justCreated: s.forId === undefined,
    }));
  }, []);

  const updateConversation = useCallback((conversation: Conversation) => {
    setState((s) => (s.forId === conversation.id ? { ...s, conversation } : s));
  }, []);

  return {
    conversation: current.conversation,
    messages: current.messages,
    loading: current.loading,
    loadingOlder: current.loadingOlder,
    hasOlder: current.olderCursor !== null,
    notFound: current.notFound,
    error: current.error,
    loadOlder,
    addTurn,
    updateConversation,
  };
}
