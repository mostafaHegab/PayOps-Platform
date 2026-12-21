import {
  lazy,
  Suspense,
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
} from 'react';
import { Button } from '../../components/ui/Button';
import { PageHeader } from '../../components/ui/PageHeader';
import { Spinner } from '../../components/ui/Spinner';
import { Toast } from '../../components/ui/Toast';
import { getErrorMessage } from '../../lib/api';
import { MAX_MESSAGE_LENGTH, sendMessage } from './api';
import styles from './CopilotPage.module.css';

// Its own chunk (react-markdown + remark-gfm, ~50 kB gzipped), downloaded with the first answer,
// so the other dashboard pages don't load it. Until then the answer shows as plain text.
const Markdown = lazy(() => import('./Markdown').then((module) => ({ default: module.Markdown })));

interface ChatMessage {
  from: 'user' | 'copilot';
  text: string;
}

/**
 * The chat with the AI Copilot, at /dashboard/copilot. The messages live only in this page:
 * leaving or reloading it starts a new chat.
 */
export function CopilotPage() {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const listRef = useRef<HTMLDivElement>(null);

  // Keep the newest message in view.
  useEffect(() => {
    const list = listRef.current;
    if (list) {
      list.scrollTop = list.scrollHeight;
    }
  }, [messages, sending]);

  async function send() {
    const text = draft.trim();
    if (!text || sending) {
      return;
    }
    setError(null);
    setDraft('');
    setSending(true);
    setMessages([...messages, { from: 'user', text }]);
    try {
      const answer = await sendMessage(text);
      setMessages([...messages, { from: 'user', text }, { from: 'copilot', text: answer }]);
    } catch (err) {
      // Back into the box, to send again without retyping; unless the next one was started.
      setMessages(messages);
      setDraft((current) => current || text);
      setError(getErrorMessage(err));
    } finally {
      setSending(false);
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

  return (
    <>
      <PageHeader
        title="AI Copilot"
        description="Ask anything. Each message is answered on its own, by a Claude model."
      >
        <Button disabled={sending || messages.length === 0} onClick={() => setMessages([])}>
          New chat
        </Button>
      </PageHeader>

      <section className={styles.chat}>
        {/* role="log": screen readers announce new messages. tabIndex: scrolls by keyboard. */}
        <div ref={listRef} className={styles.messages} role="log" aria-label="Chat" tabIndex={0}>
          {messages.length === 0 && (
            <p className={styles.empty}>Each message is answered on its own, without the others.</p>
          )}
          {/* Messages are only added at the end, so the index is a stable key. Answers are
              Markdown (never raw HTML, see Markdown); the user's own text is shown as typed. */}
          {messages.map((message, index) => (
            <div key={index} className={`${styles.message} ${styles[message.from]}`}>
              <span className={styles.sender}>{message.from === 'user' ? 'You' : 'Copilot'}</span>
              {message.from === 'copilot' ? (
                <Suspense fallback={message.text}>
                  <Markdown text={message.text} />
                </Suspense>
              ) : (
                message.text
              )}
            </div>
          ))}
          {sending && <Spinner />}
        </div>

        <form className={styles.composer} onSubmit={handleSubmit}>
          <textarea
            className={styles.input}
            aria-label="Message"
            placeholder="Enter sends, Shift+Enter starts a new line"
            rows={2}
            maxLength={MAX_MESSAGE_LENGTH}
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={handleKeyDown}
          />
          <Button type="submit" variant="primary" disabled={sending || !draft.trim()}>
            Send
          </Button>
        </form>
      </section>

      {error && <Toast kind="error" message={error} onClose={() => setError(null)} />}
    </>
  );
}
