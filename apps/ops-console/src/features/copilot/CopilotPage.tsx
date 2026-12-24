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
import { useI18n } from '../../i18n';
import { getErrorMessage } from '../../lib/api';
import { getTextDirection } from '../../lib/textDirection';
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

/** A message waiting for its saved turn. */
interface Pending {
  /** The conversation it was sent in; undefined: the first message of a new one. */
  target: string | undefined;
  question: string;
  /** The answer so far, as it streams in. */
  answer: string;
}

/**
 * Conversations with the AI Copilot, at /dashboard/copilot (a new chat) and
 * /dashboard/copilot/:conversationId. A new conversation is saved only with its first message,
 * so there is never an empty one.
 */
export function CopilotPage() {
  const { t } = useI18n();
  const { conversationId } = useParams();
  const navigate = useNavigate();
  const list = useConversationList();
  const chat = useConversation(conversationId);
  const [draft, setDraft] = useState('');
  // The message being answered and the answer so far, shown until the saved turn arrives.
  const [pending, setPending] = useState<Pending | null>(null);
  const [error, setError] = useState<string | null>(null);
  const listRef = useRef<HTMLDivElement>(null);
  // The route's conversation now, read when an answer arrives (the user may have moved on).
  const currentId = useRef(conversationId);
  useEffect(() => {
    currentId.current = conversationId;
  });

  // Scroll: to the end when messages are added at the end, unless the user scrolled up to
  // read (an answer streams in many small updates and would pull them back down each time);
  // where it was when older ones are added above (distance from the bottom is kept, so the
  // view doesn't jump). Layout effect: before the browser paints, so neither shows a jump.
  const fromBottom = useRef<number | null>(null);
  const atBottom = useRef(true);
  useLayoutEffect(() => {
    const element = listRef.current;
    if (!element) return;
    if (fromBottom.current !== null) {
      element.scrollTop = element.scrollHeight - fromBottom.current;
      fromBottom.current = null;
    } else if (atBottom.current) {
      element.scrollTop = element.scrollHeight;
    }
  }, [chat.messages, pending]);
  // Another conversation opens at its end.
  useLayoutEffect(() => {
    atBottom.current = true;
  }, [conversationId]);

  function handleScroll() {
    const element = listRef.current;
    if (!element) return;
    // A few pixels of slack: rounding, and the last line partly shown.
    atBottom.current = element.scrollHeight - element.scrollTop - element.clientHeight < 40;
  }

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
    setPending({ target, question: text, answer: '' });
    // Sending means following the answer, even if the user had scrolled up.
    atBottom.current = true;
    const onText = (piece: string) =>
      setPending((current) => current && { ...current, answer: current.answer + piece });
    try {
      const turn = target
        ? await sendMessage(target, text, onText)
        : await startConversation(text, onText);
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
  // Shown only in the chat it was sent from (the user may have opened another meanwhile).
  const shownPending = pending !== null && pending.target === conversationId ? pending : null;

  return (
    <>
      <PageHeader
        title={chat.conversation?.title ?? t.copilot.title}
        description={t.copilot.description}
      >
        <Button
          disabled={sending || (isNew && chat.messages.length === 0)}
          onClick={() => navigate('/copilot')}
        >
          {t.copilot.newChat}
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
          <div
            ref={listRef}
            className={styles.messages}
            role="log"
            aria-label={t.copilot.chat}
            tabIndex={0}
            onScroll={handleScroll}
          >
            {!isNew && !chat.loading && (
              <InfiniteScrollTrigger
                root={listRef}
                disabled={chat.loadingOlder || !chat.hasOlder}
                onVisible={loadOlder}
              />
            )}
            {(chat.loading || chat.loadingOlder) && <Spinner />}
            {chat.notFound && <p className={styles.empty}>{t.copilot.notFound}</p>}
            {chat.error && (
              <p className={styles.empty}>{t.copilot.couldNotLoadMessages(chat.error)}</p>
            )}
            {isNew && chat.messages.length === 0 && !sending && (
              <p className={styles.empty}>{t.copilot.empty}</p>
            )}
            {/* Answers are Markdown (never raw HTML, see Markdown); the user's own text is shown
                as typed. */}
            {chat.messages.map((message) => (
              <div key={message.id} className={`${styles.message} ${styles[message.role]}`}>
                <span className={styles.sender}>
                  {message.role === 'user' ? t.copilot.you : t.copilot.assistant}
                </span>
                {/* Each text in its own direction: a chat can have English and Arabic in it. */}
                <div dir={getTextDirection(message.content)}>
                  {message.role === 'assistant' ? (
                    <Suspense fallback={message.content}>
                      <Markdown text={message.content} />
                    </Suspense>
                  ) : (
                    message.content
                  )}
                </div>
              </div>
            ))}
            {shownPending && (
              <>
                <div className={`${styles.message} ${styles.user}`}>
                  <span className={styles.sender}>{t.copilot.you}</span>
                  <div dir={getTextDirection(shownPending.question)}>{shownPending.question}</div>
                </div>
                {/* The loader until the first piece arrives, then the answer as it is written
                    (Markdown re-rendered as it grows; an unclosed **bold** shows as text until
                    its end arrives). aria-busy: screen readers wait for the whole answer. */}
                {shownPending.answer === '' ? (
                  <Spinner />
                ) : (
                  <div
                    className={`${styles.message} ${styles.assistant}`}
                    aria-busy="true"
                    data-testid="streaming-answer"
                  >
                    <span className={styles.sender}>{t.copilot.assistant}</span>
                    <div dir={getTextDirection(shownPending.answer)}>
                      <Suspense fallback={shownPending.answer}>
                        <Markdown text={shownPending.answer} />
                      </Suspense>
                    </div>
                  </div>
                )}
              </>
            )}
          </div>

          <form className={styles.composer} onSubmit={handleSubmit}>
            <textarea
              className={styles.input}
              aria-label={t.copilot.message}
              placeholder={t.copilot.placeholder}
              dir={getTextDirection(draft)}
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
              {t.copilot.send}
            </Button>
          </form>
        </section>
      </div>

      {error && <Toast kind="error" message={error} onClose={() => setError(null)} />}
    </>
  );
}
