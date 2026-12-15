import { useEffect, useState } from 'react';
import { Button } from '../../components/ui/Button';
import { Spinner } from '../../components/ui/Spinner';
import { Toast } from '../../components/ui/Toast';
import { getErrorMessage } from '../../lib/api';
import { getWebhookEvents, type WebhookEvent, type WebhookEventFilters } from './api';
import { WebhookEventsFilters } from './WebhookEventsFilters';
import styles from './WebhookEventsPage.module.css';
import { WebhookEventsTable } from './WebhookEventsTable';

/** The webhook events page: filters and the list. */
export function WebhookEventsPage() {
  const [filters, setFilters] = useState<WebhookEventFilters>({});
  const [events, setEvents] = useState<WebhookEvent[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Loads the first page when the page opens, and again whenever `filters` changes.
  useEffect(() => {
    getWebhookEvents(filters)
      .then((page) => {
        setEvents(page.items);
        setNextCursor(page.nextCursor);
      })
      .catch((err: unknown) => setError(getErrorMessage(err)))
      .finally(() => setLoading(false));
  }, [filters]);

  // The buttons are disabled while loading, so two requests never run at the same time and
  // an old answer can't replace a newer one.
  function search(newFilters: WebhookEventFilters) {
    setLoading(true);
    setError(null);
    setEvents([]);
    setNextCursor(null);
    setFilters(newFilters); // runs the effect above
  }

  async function loadMore(cursor: string) {
    setLoading(true);
    setError(null);
    try {
      const page = await getWebhookEvents(filters, cursor);
      setEvents([...events, ...page.items]);
      setNextCursor(page.nextCursor);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }

  return (
    <>
      <div className={styles.heading}>
        <div>
          <h1>Webhook events</h1>
          <p>What payment providers sent us, newest first.</p>
        </div>
        {/* A copy is a new object, so React sees a change and the effect runs again. */}
        <Button disabled={loading} onClick={() => search({ ...filters })}>
          Refresh
        </Button>
      </div>

      <WebhookEventsFilters disabled={loading} onSearch={search} />

      {events.length > 0 && <WebhookEventsTable events={events} />}
      {loading && <Spinner />}
      {error && (
        // Closable only when there are rows: otherwise the page would say "No events found".
        <Toast
          kind="error"
          message={`Could not load the webhook events: ${error}`}
          onClose={events.length > 0 ? () => setError(null) : undefined}
        />
      )}
      {!loading && !error && events.length === 0 && <p>No webhook events found.</p>}

      {nextCursor && (
        <div className={styles.footer}>
          <Button disabled={loading} onClick={() => void loadMore(nextCursor)}>
            Load more
          </Button>
        </div>
      )}
    </>
  );
}
