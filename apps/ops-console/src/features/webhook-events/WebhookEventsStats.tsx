import { useEffect, useState } from 'react';
import { StatCard, StatCards, StatsError } from '../../components/ui/StatCards';
import { useI18n } from '../../i18n';
import { getErrorMessage } from '../../lib/api';
import { getWebhookEventStats, type WebhookEventFilters, type WebhookEventStats } from './api';

// label: the text's name in the dictionary (t.webhooks).
const cards = [
  { name: 'total', label: 'totalEvents', tone: 'blue' },
  { name: 'succeeded', label: 'succeeded', tone: 'teal' },
  { name: 'failed', label: 'failed', tone: 'red' },
  { name: 'pending', label: 'pending', tone: 'amber' },
] as const;

/**
 * One card per status, counting every event that matches the filters, not only the rows
 * loaded below. It has its own request, so a slow count doesn't hold up the list.
 */
export function WebhookEventsStats({ filters }: { filters: WebhookEventFilters }) {
  const { t, formatNumber, formatPercent } = useI18n();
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
          label={t.webhooks[label]}
          tone={tone}
          value={stats ? formatNumber(stats[name]) : '…'}
          note={
            name !== 'total' &&
            stats !== null &&
            stats.total > 0 &&
            t.webhooks.ofEvents(formatPercent(stats[name] / stats.total))
          }
        />
      ))}
    </StatCards>
  );
}
