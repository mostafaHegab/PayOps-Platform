import { useRef, useState, type KeyboardEvent } from 'react';
import { NavLink } from 'react-router';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { Icon } from '../../components/ui/Icon';
import { InfiniteScrollTrigger } from '../../components/ui/InfiniteScrollTrigger';
import { Spinner } from '../../components/ui/Spinner';
import { useI18n } from '../../i18n';
import { getTextDirection } from '../../lib/textDirection';
import { MAX_TITLE_LENGTH, type Conversation } from './api';
import type { ConversationList as List } from './useConversationList';
import styles from './ConversationList.module.css';

const isToday = (iso: string) => new Date(iso).toDateString() === new Date().toDateString();

interface ConversationListProps {
  list: List;
  /** The open conversation, highlighted. */
  activeId: string | undefined;
  /** A message is being sent in this one: it can't be renamed or deleted until answered. */
  busyId: string | undefined;
  /** Saves a new title; resolves when done, failed or not (the page reports failures). */
  onRename: (conversation: Conversation, title: string) => Promise<void>;
  /** Deletes after the user confirmed; resolves when done, failed or not. */
  onDelete: (conversation: Conversation) => Promise<void>;
}

/**
 * The conversations, most recently active first. Scrolling to the end loads the next page,
 * with a loader while it comes. Each one can be renamed (in place) or deleted (after a
 * confirmation).
 */
export function ConversationList({
  list,
  activeId,
  busyId,
  onRename,
  onDelete,
}: ConversationListProps) {
  const { t, formatDate, formatTime } = useI18n();
  const scroller = useRef<HTMLElement>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [toDelete, setToDelete] = useState<Conversation | null>(null);
  // Being renamed or deleted on the server: its buttons wait.
  const [workingId, setWorkingId] = useState<string | null>(null);
  const empty = !list.loading && !list.error && list.items.length === 0;

  async function saveTitle(conversation: Conversation, title: string | null) {
    // null: cancelled. Unchanged: nothing to send.
    if (title === null || title === conversation.title) {
      setEditingId(null);
      return;
    }
    setWorkingId(conversation.id);
    await onRename(conversation, title);
    setWorkingId(null);
    setEditingId(null);
  }

  async function confirmDelete(conversation: Conversation) {
    setWorkingId(conversation.id);
    await onDelete(conversation);
    setWorkingId(null);
  }

  return (
    <nav ref={scroller} className={styles.list} aria-label={t.copilot.conversations}>
      {list.items.map((conversation) => {
        const locked = conversation.id === busyId || conversation.id === workingId;
        const active = conversation.id === activeId;
        return (
          <div key={conversation.id} className={`${styles.row} ${active ? styles.active : ''}`}>
            {editingId === conversation.id ? (
              <TitleField
                title={conversation.title}
                saving={workingId === conversation.id}
                onDone={(title) => void saveTitle(conversation, title)}
              />
            ) : (
              <NavLink to={`/copilot/${conversation.id}`} className={styles.item}>
                <span className={styles.title} dir={getTextDirection(conversation.title)}>
                  {conversation.title}
                </span>
                <time className={styles.when} dateTime={conversation.lastMessageAt}>
                  {/* "3:57 PM" for today, "Dec 10, 2026" before. */}
                  {isToday(conversation.lastMessageAt)
                    ? formatTime(conversation.lastMessageAt)
                    : formatDate(conversation.lastMessageAt)}
                </time>
              </NavLink>
            )}
            {editingId !== conversation.id && (
              <div className={styles.actions}>
                <button
                  type="button"
                  className={styles.action}
                  aria-label={t.copilot.renameTitle(conversation.title)}
                  title={t.copilot.rename}
                  disabled={locked}
                  onClick={() => setEditingId(conversation.id)}
                >
                  <Icon name="pencil" size={16} />
                </button>
                <button
                  type="button"
                  className={styles.action}
                  aria-label={t.copilot.deleteTitle(conversation.title)}
                  title={t.common.delete}
                  disabled={locked}
                  onClick={() => setToDelete(conversation)}
                >
                  <Icon name="trash" size={16} />
                </button>
              </div>
            )}
          </div>
        );
      })}
      {empty && <p className={styles.note}>{t.copilot.noConversations}</p>}
      {list.error && (
        <p className={styles.note}>{t.copilot.couldNotLoadConversations(list.error)}</p>
      )}
      {list.loading && <Spinner />}
      <InfiniteScrollTrigger
        root={scroller}
        disabled={list.loading || !list.hasMore || list.error !== null}
        onVisible={list.loadMore}
      />

      {toDelete && (
        <ConfirmDialog
          title={t.copilot.deleteQuestion}
          message={t.copilot.deleteWarning(toDelete.title)}
          confirmLabel={t.common.delete}
          danger
          onConfirm={() => void confirmDelete(toDelete)}
          onClose={() => setToDelete(null)}
        />
      )}
    </nav>
  );
}

/**
 * The title as a text box, in place of the link. Enter or leaving the box saves; Escape
 * cancels. Calls onDone once: with the new title, or null for no change.
 */
function TitleField({
  title,
  saving,
  onDone,
}: {
  title: string;
  saving: boolean;
  onDone: (title: string | null) => void;
}) {
  const { t } = useI18n();
  const [value, setValue] = useState(title);
  // Enter saves, then the box is disabled and loses focus, which would save a second time.
  const done = useRef(false);

  function finish(save: boolean) {
    if (done.current) return;
    done.current = true;
    const next = value.trim();
    // A blank title is not saved (the service would reject it); the old one stays.
    onDone(save && next !== '' ? next : null);
  }

  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
      event.preventDefault();
      finish(true);
    } else if (event.key === 'Escape') {
      event.preventDefault();
      finish(false);
    }
  }

  return (
    <input
      className={styles.titleInput}
      aria-label={t.copilot.conversationTitle}
      dir={getTextDirection(value)}
      maxLength={MAX_TITLE_LENGTH}
      value={value}
      disabled={saving}
      // The user asked to rename: put the cursor in the box, with the title selected.
      autoFocus
      onFocus={(event) => event.target.select()}
      onChange={(event) => setValue(event.target.value)}
      onKeyDown={handleKeyDown}
      onBlur={() => finish(true)}
    />
  );
}
