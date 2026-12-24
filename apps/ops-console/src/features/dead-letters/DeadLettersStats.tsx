import { useEffect, useState } from 'react';
import { StatCard, StatCards, StatsError } from '../../components/ui/StatCards';
import { useI18n } from '../../i18n';
import { getErrorMessage } from '../../lib/api';
import { getDeadLetterStats, type DeadLetterFilters, type DeadLetterStats } from './api';

// label and note: the texts' names in the dictionary (t.deadLetters).
const cards = [
  { name: 'total', label: 'totalMessages', tone: 'blue', note: null },
  { name: 'pending', label: 'pending', tone: 'amber', note: 'pendingNote' },
  { name: 'requeued', label: 'requeued', tone: 'teal', note: 'requeuedNote' },
] as const;

/**
 * One card per status, counting every dead letter that matches the filters, not only the rows
 * loaded below. It has its own request, so a failed count doesn't hide the list.
 */
export function DeadLettersStats({ filters }: { filters: DeadLetterFilters }) {
  const { t, formatNumber } = useI18n();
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
          label={t.deadLetters[label]}
          tone={tone}
          value={stats ? formatNumber(stats[name]) : '…'}
          note={note && t.deadLetters[note]}
        />
      ))}
    </StatCards>
  );
}
