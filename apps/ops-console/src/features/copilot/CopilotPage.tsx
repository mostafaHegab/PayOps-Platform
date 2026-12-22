import {
  lazy,
  Suspense,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
} from 'react';
import { useNavigate, useParams } from 'react-router';
import { Button } from '../../components/ui/Button';
import { InfiniteScrollTrigger } from '../../components/ui/InfiniteScrollTrigger';
import { PageHeader } from '../../components/ui/PageHeader';
import { Spinner } from '../../components/ui/Spinner';
import { Toast } from '../../components/ui/Toast';
import { getErrorMessage } from '../../lib/api';
import {
  deleteConversation,
  isNotFound,
  MAX_MESSAGE_LENGTH,
  renameConversation,
  sendMessage,
  startConversation,
  type Conversation,
} from './api';
import { ConversationList } from './ConversationList';
import { useConversation } from './useConversation';
import { useConversationList } from './useConversationList';
import styles from './CopilotPage.module.css';

// Its own chunk (react-markdown + remark-gfm, ~50 kB gzipped), downloaded with the first answer,
// so the other dashboard pages don't load it. Until then the answer shows as plain text.
const Markdown = lazy(() => import('./Markdown').then((module) => ({ default: module.Markdown })));

/**
 * Conversations with the AI Copilot, at /dashboard/copilot (a new chat) and
 * /dashboard/copilot/:conversationId. A new conversation is saved only with its first message,
 * so there is never an empty one.
 */
export function CopilotPage() {
  const { conversationId } = useParams();
  const navigate = useNavigate();
  const list = useConversationList();
  const chat = useConversation(conversationId);
  const [draft, setDraft] = useState('');
  // The message being answered, shown until the saved turn comes back.
  const [pending, setPending] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const listRef = useRef<HTMLDivElement>(null);
  // The route's conversation now, read when an answer arrives (the user may have moved on).
  const currentId = useRef(conversationId);
  useEffect(() => {
    currentId.current = conversationId;
  });

  // Scroll: to the end when messages are added at the end; where it was when older ones are
  // added above (distance from the bottom is kept, so the view doesn't jump). Layout effect:
  // before the browser paints, so neither shows a jump.
  const fromBottom = useRef<number | null>(null);
  useLayoutEffect(() => {
    const element = listRef.current;
    if (!element) return;
    if (fromBottom.current !== null) {
      element.scrollTop = element.scrollHeight - fromBottom.current;
      fromBottom.current = null;
    } else {
      element.scrollTop = element.scrollHeight;
    }
  }, [chat.messages, pending]);

  function loadOlder() {
    const element = listRef.current;
    if (element) fromBottom.current = element.scrollHeight - element.scrollTop;
    chat.loadOlder();
  }

  async function send() {
    const text = draft.trim();
    if (!text || pending !== null) {
      return;
    }
    const target = conversationId;
    setError(null);
    setDraft('');
    setPending(text);
    try {
      const turn = target ? await sendMessage(target, text) : await startConversation(text);
      list.moveToTop(turn.conversation);
      // Still on the chat it was sent from? Then show it (otherwise it is in the list).
      if (currentId.current === target) {
        chat.addTurn(turn);
        if (!target) {
          navigate(`/copilot/${turn.conversation.id}`);
        }
      }
    } catch (err) {
      // Back into the box, to send again without retyping; unless the next one was started.
      setDraft((current) => current || text);
      setError(getErrorMessage(err));
    } finally {
      setPending(null);
    }
  }

  async function rename(conversation: Conversation, title: string) {
    try {
      const renamed = await renameConversation(conversation.id, title);
      list.replace(renamed);
      chat.updateConversation(renamed);
    } catch (err) {
      // Deleted meanwhile (another tab): take it out of the list too.
      if (isNotFound(err)) list.remove(conversation.id);
      setError(getErrorMessage(err));
    }
  }

  async function remove(conversation: Conversation) {
    try {
      await deleteConversation(conversation.id);
    } catch (err) {
      // Not found: already deleted (another tab), which is what the user wanted.
      if (!isNotFound(err)) {
        setError(getErrorMessage(err));
        return;
      }
    }
    list.remove(conversation.id);
    // The open one is gone: back to a new chat.
    if (currentId.current === conversation.id) {
      navigate('/copilot');
    }
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); // the browser would reload the page
    void send();
  }

  function handleKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    // isComposing: this Enter picks a word in an input method (e.g. Japanese), not "send".
    if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      void send();
    }
  }

  const sending = pending !== null;
  const isNew = conversationId === undefined;

  return (
    <>
      <PageHeader
        title={chat.conversation?.title ?? 'AI Copilot'}
        description="Ask anything. Conversations are saved; pick one on the left to continue it."
      >
        <Button
          disabled={sending || (isNew && chat.messages.length === 0)}
          onClick={() => navigate('/copilot')}
        >
          New chat
        </Button>
      </PageHeader>

      <div className={styles.layout}>
        <ConversationList
          list={list}
          activeId={conversationId}
          // Not while a message is sent in it: the answer would bring it back to the list.
          busyId={sending ? conversationId : undefined}
          onRename={rename}
          onDelete={remove}
        />

        <section className={styles.chat}>
          {/* role="log": screen readers announce new messages. tabIndex: scrolls by keyboard. */}
          <div ref={listRef} className={styles.messages} role="log" aria-label="Chat" tabIndex={0}>
            {!isNew && !chat.loading && (
              <InfiniteScrollTrigger
                root={listRef}
                disabled={chat.loadingOlder || !chat.hasOlder}
                onVisible={loadOlder}
              />
            )}
            {(chat.loading || chat.loadingOlder) && <Spinner />}
            {chat.notFound && <p className={styles.empty}>This conversation doesn't exist.</p>}
            {chat.error && <p className={styles.empty}>Couldn't load the messages: {chat.error}</p>}
            {isNew && chat.messages.length === 0 && !sending && (
              <p className={styles.empty}>
                Start a conversation: it is saved, and titled, with your first message.
              </p>
            )}
            {/* Answers are Markdown (never raw HTML, see Markdown); the user's own text is shown
                as typed. */}
            {chat.messages.map((message) => (
              <div key={message.id} className={`${styles.message} ${styles[message.role]}`}>
                <span className={styles.sender}>{message.role === 'user' ? 'You' : 'Copilot'}</span>
                {message.role === 'assistant' ? (
                  <Suspense fallback={message.content}>
                    <Markdown text={message.content} />
                  </Suspense>
                ) : (
                  message.content
                )}
              </div>
            ))}
            {pending !== null && (
              <>
                <div className={`${styles.message} ${styles.user}`}>
                  <span className={styles.sender}>You</span>
                  {pending}
                </div>
                <Spinner />
              </>
            )}
          </div>

          <form className={styles.composer} onSubmit={handleSubmit}>
            <textarea
              className={styles.input}
              aria-label="Message"
              placeholder="Enter sends, Shift+Enter starts a new line"
              rows={2}
              maxLength={MAX_MESSAGE_LENGTH}
              value={draft}
              disabled={chat.notFound}
              onChange={(event) => setDraft(event.target.value)}
              onKeyDown={handleKeyDown}
            />
            <Button
              type="submit"
              variant="primary"
              disabled={sending || !draft.trim() || chat.notFound}
            >
              Send
            </Button>
          </form>
        </section>
      </div>

      {error && <Toast kind="error" message={error} onClose={() => setError(null)} />}
    </>
  );
}
