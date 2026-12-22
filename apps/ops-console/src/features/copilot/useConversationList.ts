import { useCallback, useEffect, useRef, useState } from 'react';
import { getErrorMessage } from '../../lib/api';
import { listConversations, type Conversation } from './api';

export interface ConversationList {
  /** Most recently active first. */
  items: Conversation[];
  /** A page is being fetched (the first one, or the next). */
  loading: boolean;
  /** More pages exist on the server. */
  hasMore: boolean;
  error: string | null;
  /** Fetches the next page; does nothing while one is loading or when there are no more. */
  loadMore: () => void;
  /** Puts a conversation at the top: a new one, or one that just got a message. */
  moveToTop: (conversation: Conversation) => void;
  /** Shows a conversation's new details where it is (a rename doesn't move it). */
  replace: (conversation: Conversation) => void;
  /** Takes a deleted conversation out. */
  remove: (id: string) => void;
}

/**
 * The conversation list, one page at a time, newest first. Pages are merged by id: a
 * conversation continued while paging moves up on the server, so a later page can repeat it.
 */
export function useConversationList(): ConversationList {
  const [items, setItems] = useState<Conversation[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // A ref, not state: two triggers in the same render must not both start a fetch.
  const inFlight = useRef(false);

  const loadMore = useCallback(() => {
    if (inFlight.current || !hasMore) {
      return;
    }
    inFlight.current = true;
    setLoading(true);
    setError(null);
    listConversations(cursor)
      .then((page) => {
        setItems((current) => {
          const known = new Set(current.map((item) => item.id));
          return [...current, ...page.items.filter((item) => !known.has(item.id))];
        });
        setCursor(page.nextCursor);
        setHasMore(page.nextCursor !== null);
      })
      .catch((err: unknown) => setError(getErrorMessage(err)))
      .finally(() => {
        inFlight.current = false;
        setLoading(false);
      });
  }, [cursor, hasMore]);

  // The first page, once. loadMore is stable until it has loaded, so this runs only on mount.
  const loadedFirst = useRef(false);
  useEffect(() => {
    if (!loadedFirst.current) {
      loadedFirst.current = true;
      loadMore();
    }
  }, [loadMore]);

  const moveToTop = useCallback((conversation: Conversation) => {
    setItems((current) => [conversation, ...current.filter((item) => item.id !== conversation.id)]);
  }, []);

  const replace = useCallback((conversation: Conversation) => {
    setItems((current) =>
      current.map((item) => (item.id === conversation.id ? conversation : item)),
    );
  }, []);

  const remove = useCallback((id: string) => {
    setItems((current) => current.filter((item) => item.id !== id));
  }, []);

  return { items, loading, hasMore, error, loadMore, moveToTop, replace, remove };
}
