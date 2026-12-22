import { useRef } from 'react';
import { NavLink } from 'react-router';
import { InfiniteScrollTrigger } from '../../components/ui/InfiniteScrollTrigger';
import { Spinner } from '../../components/ui/Spinner';
import type { ConversationList as List } from './useConversationList';
import styles from './ConversationList.module.css';

const time = new Intl.DateTimeFormat('en-US', { timeStyle: 'short' });
const date = new Intl.DateTimeFormat('en-US', { dateStyle: 'medium' });

/** "3:57 PM" for today, "Dec 10, 2026" before. */
function formatWhen(iso: string): string {
  const at = new Date(iso);
  return at.toDateString() === new Date().toDateString() ? time.format(at) : date.format(at);
}

/**
 * The conversations, most recently active first. Scrolling to the end loads the next page,
 * with a loader while it comes.
 */
export function ConversationList({ list }: { list: List }) {
  const scroller = useRef<HTMLElement>(null);
  const empty = !list.loading && !list.error && list.items.length === 0;

  return (
    <nav ref={scroller} className={styles.list} aria-label="Conversations">
      {list.items.map((conversation) => (
        <NavLink
          key={conversation.id}
          to={`/copilot/${conversation.id}`}
          className={({ isActive }) => `${styles.item} ${isActive ? styles.active : ''}`}
        >
          <span className={styles.title}>{conversation.title}</span>
          <time className={styles.when} dateTime={conversation.lastMessageAt}>
            {formatWhen(conversation.lastMessageAt)}
          </time>
        </NavLink>
      ))}
      {empty && <p className={styles.note}>No conversations yet.</p>}
      {list.error && <p className={styles.note}>Couldn't load conversations: {list.error}</p>}
      {list.loading && <Spinner />}
      <InfiniteScrollTrigger
        root={scroller}
        disabled={list.loading || !list.hasMore || list.error !== null}
        onVisible={list.loadMore}
      />
    </nav>
  );
}
