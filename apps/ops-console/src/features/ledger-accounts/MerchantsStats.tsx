import { useEffect, useState } from 'react';
import { StatCard, StatCards, StatsError } from '../../components/ui/StatCards';
import { getErrorMessage } from '../../lib/api';
import { AccountTotals } from './AccountTotals';
import {
  getLedgerAccountStats,
  type AccountType,
  type LedgerAccountFilters,
  type LedgerAccountStats,
} from './api';

const number = new Intl.NumberFormat('en-US');

/**
 * Statistics of every account that matches the filters, not only the rows loaded below. It
 * has its own request, so a slow sum doesn't hold up the list.
 */
export function MerchantsStats({ filters }: { filters: LedgerAccountFilters }) {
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
      <StatCard label="Accounts" tone="blue" value={stats ? number.format(stats.accounts) : '…'} />
      <StatCard
        label="Merchants"
        tone="teal"
        value={stats ? number.format(stats.merchants) : '…'}
      />
      <StatCard
        label="Provider clearing"
        tone="amber"
        value={totalsOf('provider_clearing')}
        note="Net: debit is owed to us"
      />
      <StatCard
        label="Merchant payable"
        tone="violet"
        value={totalsOf('merchant_payable')}
        note="Net: credit is what we owe"
      />
    </StatCards>
  );
}
