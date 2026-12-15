import { useEffect, useState } from 'react';
import { getErrorMessage } from '../../lib/api';
import { getWebhookEventStats, type WebhookEventFilters, type WebhookEventStats } from './api';
import styles from './WebhookEventsStats.module.css';

const cards = [
  { name: 'total', label: 'Total events' },
  { name: 'succeeded', label: 'Succeeded' },
  { name: 'failed', label: 'Failed' },
  { name: 'pending', label: 'Pending' },
] as const;

const number = new Intl.NumberFormat('en-US');
const percent = new Intl.NumberFormat('en-US', { style: 'percent', maximumFractionDigits: 1 });

/**
 * One card per status, counting every event that matches the filters, not only the rows
 * loaded below. It has its own request, so a slow count doesn't hold up the list.
 */
export function WebhookEventsStats({ filters }: { filters: WebhookEventFilters }) {
  const [stats, setStats] = useState<WebhookEventStats | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    getWebhookEventStats(filters)
      .then(setStats)
      .catch((err: unknown) => setError(getErrorMessage(err)));
  }, [filters]);

  if (error) {
    return <p className={styles.error}>Could not load the statistics: {error}</p>;
  }

  return (
    <dl className={styles.cards}>
      {cards.map(({ name, label }) => (
        <div key={name} className={`${styles.card} ${styles[name]}`}>
          <dt>{label}</dt>
          <dd className={styles.value}>{stats ? number.format(stats[name]) : '…'}</dd>
          <dd className={styles.share}>
            {name !== 'total' &&
              stats !== null &&
              stats.total > 0 &&
              `${percent.format(stats[name] / stats.total)} of events`}
          </dd>
        </div>
      ))}
    </dl>
  );
}
