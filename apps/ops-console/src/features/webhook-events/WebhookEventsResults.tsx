import { useEffect, useState } from 'react';
import { Button } from '../../components/ui/Button';
import { Spinner } from '../../components/ui/Spinner';
import { Toast } from '../../components/ui/Toast';
import { useI18n } from '../../i18n';
import { getErrorMessage } from '../../lib/api';
import { getWebhookEvents, type WebhookEvent, type WebhookEventFilters } from './api';
import { WebhookEventsStats } from './WebhookEventsStats';
import styles from './WebhookEventsPage.module.css';
import { WebhookEventsTable } from './WebhookEventsTable';

/**
 * The statistics and the list for one set of filters. The page gives it a new `key` for new
 * filters, so here they never change.
 */
export function WebhookEventsResults({ initialFilters }: { initialFilters: WebhookEventFilters }) {
  const { t } = useI18n();
  // Kept in state: the page builds a new object on every render, and the effect below would
  // take each one for a change.
  const [filters] = useState(initialFilters);
  const [events, setEvents] = useState<WebhookEvent[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    getWebhookEvents(filters)
      .then((page) => {
        setEvents(page.items);
        setNextCursor(page.nextCursor);
      })
      .catch((err: unknown) => setError(getErrorMessage(err)))
      .finally(() => setLoading(false));
  }, [filters]);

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
      <WebhookEventsStats filters={filters} />

      {events.length > 0 && <WebhookEventsTable events={events} />}
      {loading && <Spinner />}
      {error && (
        // Closable only when there are rows: otherwise the page would say "No events found".
        <Toast
          kind="error"
          message={t.webhooks.couldNotLoad(error)}
          onClose={events.length > 0 ? () => setError(null) : undefined}
        />
      )}
      {!loading && !error && events.length === 0 && <p>{t.webhooks.none}</p>}

      {nextCursor && (
        <div className={styles.footer}>
          <Button disabled={loading} onClick={() => void loadMore(nextCursor)}>
            {t.common.loadMore}
          </Button>
        </div>
      )}
    </>
  );
}
