import { useEffect, useState } from 'react';
import { StatCard, StatCards, StatsError } from '../../components/ui/StatCards';
import { useI18n } from '../../i18n';
import { getErrorMessage } from '../../lib/api';
import { AccountTotals } from './AccountTotals';
import {
  getLedgerAccountStats,
  type AccountType,
  type LedgerAccountFilters,
  type LedgerAccountStats,
} from './api';

/**
 * Statistics of every account that matches the filters, not only the rows loaded below. It
 * has its own request, so a slow sum doesn't hold up the list.
 */
export function MerchantsStats({ filters }: { filters: LedgerAccountFilters }) {
  const { t, formatNumber } = useI18n();
  const [stats, setStats] = useState<LedgerAccountStats | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    getLedgerAccountStats(filters)
      .then(setStats)
      .catch((err: unknown) => setError(getErrorMessage(err)));
  }, [filters]);

  if (error) {
    return <StatsError message={error} />;
  }

  const totalsOf = (type: AccountType) =>
    stats ? <AccountTotals totals={stats.totals.filter((total) => total.type === type)} /> : '…';

  return (
    <StatCards>
      <StatCard
        label={t.ledger.accounts}
        tone="blue"
        value={stats ? formatNumber(stats.accounts) : '…'}
      />
      <StatCard
        label={t.ledger.merchantsTitle}
        tone="teal"
        value={stats ? formatNumber(stats.merchants) : '…'}
      />
      <StatCard
        label={t.ledger.accountNames.provider_clearing}
        tone="amber"
        value={totalsOf('provider_clearing')}
        note={t.ledger.clearingNote}
      />
      <StatCard
        label={t.ledger.accountNames.merchant_payable}
        tone="violet"
        value={totalsOf('merchant_payable')}
        note={t.ledger.payableNote}
      />
    </StatCards>
  );
}
