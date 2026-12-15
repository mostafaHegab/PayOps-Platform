import { useEffect, useState } from 'react';
import { StatCard, StatCards, StatsError } from '../../components/ui/StatCards';
import { getErrorMessage } from '../../lib/api';
import { getWebhookEventStats, type WebhookEventFilters, type WebhookEventStats } from './api';

const cards = [
  { name: 'total', label: 'Total events', tone: 'blue' },
  { name: 'succeeded', label: 'Succeeded', tone: 'teal' },
  { name: 'failed', label: 'Failed', tone: 'red' },
  { name: 'pending', label: 'Pending', tone: 'amber' },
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
    return <StatsError message={error} />;
  }

  return (
    <StatCards>
      {cards.map(({ name, label, tone }) => (
        <StatCard
          key={name}
          label={label}
          tone={tone}
          value={stats ? number.format(stats[name]) : '…'}
          note={
            name !== 'total' &&
            stats !== null &&
            stats.total > 0 &&
            `${percent.format(stats[name] / stats.total)} of events`
          }
        />
      ))}
    </StatCards>
  );
}
