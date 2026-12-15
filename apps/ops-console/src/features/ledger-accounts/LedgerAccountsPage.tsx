import { DateRangePicker } from '../../components/filters/DateRangePicker';
import { SelectField, TextField } from '../../components/filters/fields';
import { FilterMenu } from '../../components/filters/FilterMenu';
import { Button } from '../../components/ui/Button';
import { PageHeader } from '../../components/ui/PageHeader';
import { readDateRange, toTimes } from '../../lib/dateRange';
import { useUrlFilters } from '../../lib/useUrlFilters';
import { LedgerResults } from './LedgerResults';

// The operations that move money; the ledger has no others.
const operations = ['purchase', 'capture', 'refund', 'chargeback'];

/** The ledger page: the filters, one merchant's balances, and the transactions. */
export function LedgerAccountsPage() {
  const { params, key, update } = useUrlFilters();
  const range = readDateRange(params, 'all');
  const times = toTimes(range);
  const menuFilters = {
    merchantId: params.get('merchantId') ?? undefined,
    operation: params.get('operation') ?? undefined,
  };

  return (
    <>
      <PageHeader
        title="Ledger accounts"
        description="Merchant balances and the transactions behind them."
      >
        <DateRangePicker value={range} onChange={update} />
        <FilterMenu count={Object.values(menuFilters).filter(Boolean).length} onApply={update}>
          <TextField label="Merchant ID" name="merchantId" value={params.get('merchantId')} />
          <SelectField
            label="Operation"
            name="operation"
            value={params.get('operation')}
            options={operations}
          />
        </FilterMenu>
        <Button onClick={() => update({})}>Refresh</Button>
      </PageHeader>

      <LedgerResults
        key={key}
        initialFilters={{ ...menuFilters, createdFrom: times.from, createdTo: times.to }}
      />
    </>
  );
}
