import { useEffect, useState } from 'react';
import { StatCard, StatCards, StatsError } from '../../components/ui/StatCards';
import { useI18n } from '../../i18n';
import { getErrorMessage } from '../../lib/api';
import styles from './AccountTotals.module.css';
import { getLedgerTransactionStats, type LedgerFilters, type LedgerTransactionStats } from './api';

// label: the text's name in the dictionary (t.ledger).
const cards = [
  { operation: 'purchase', label: 'purchases', tone: 'teal' },
  { operation: 'capture', label: 'captures', tone: 'violet' },
  { operation: 'refund', label: 'refunds', tone: 'amber' },
  { operation: 'chargeback', label: 'chargebacks', tone: 'red' },
] as const;

/**
 * Statistics of every transaction that matches the filters, not only the rows loaded below:
 * how many, and the amount of each operation. It has its own request, so a slow sum doesn't
 * hold up the list. Like the list, it gets a new `key` for new filters.
 */
export function LedgerTransactionsStats({ initialFilters }: { initialFilters: LedgerFilters }) {
  const { t, formatMoney, formatNumber } = useI18n();
  const [filters] = useState(initialFilters);
  const [stats, setStats] = useState<LedgerTransactionStats | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    getLedgerTransactionStats(filters)
      .then(setStats)
      .catch((err: unknown) => setError(getErrorMessage(err)));
  }, [filters]);

  if (error) {
    return <StatsError message={error} />;
  }

  return (
    <StatCards>
      <StatCard
        label={t.ledger.transactionsTitle}
        tone="blue"
        value={stats ? formatNumber(stats.transactions) : '…'}
      />
      {cards.map(({ operation, label, tone }) => {
        // One total per currency: amounts in different currencies can't be added up.
        const totals = stats?.totals.filter((total) => total.operation === operation) ?? [];
        const count = totals.reduce((sum, total) => sum + total.transactions, 0);
        return (
          <StatCard
            key={operation}
            label={t.ledger[label]}
            tone={tone}
            value={
              totals.length > 0
                ? totals.map(({ currency, amountMinor }) => (
                    <div key={currency} className={styles.total}>
                      {formatMoney(amountMinor, currency)}
                    </div>
                  ))
                : stats
                  ? '–'
                  : '…'
            }
            note={count > 0 && t.chart.units.transactions.count(count)}
          />
        );
      })}
    </StatCards>
  );
}
