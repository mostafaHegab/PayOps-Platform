import { useEffect, useState } from 'react';
import { StatCard, StatCards, StatsError } from '../../components/ui/StatCards';
import { getErrorMessage } from '../../lib/api';
import { getDeadLetterStats, type DeadLetterFilters, type DeadLetterStats } from './api';

const cards = [
  { name: 'total', label: 'Total messages', tone: 'blue', note: '' },
  { name: 'pending', label: 'Pending', tone: 'amber', note: 'Waiting for a decision' },
  { name: 'requeued', label: 'Requeued', tone: 'teal', note: 'Sent back to the queue' },
] as const;

const number = new Intl.NumberFormat('en-US');

/**
 * One card per status, counting every dead letter that matches the filters, not only the rows
 * loaded below. It has its own request, so a failed count doesn't hide the list.
 */
export function DeadLettersStats({ filters }: { filters: DeadLetterFilters }) {
  const [stats, setStats] = useState<DeadLetterStats | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    getDeadLetterStats(filters)
      .then(setStats)
      .catch((err: unknown) => setError(getErrorMessage(err)));
  }, [filters]);

  if (error) {
    return <StatsError message={error} />;
  }

  return (
    <StatCards>
      {cards.map(({ name, label, tone, note }) => (
        <StatCard
          key={name}
          label={label}
          tone={tone}
          value={stats ? number.format(stats[name]) : '…'}
          note={note}
        />
      ))}
    </StatCards>
  );
}
