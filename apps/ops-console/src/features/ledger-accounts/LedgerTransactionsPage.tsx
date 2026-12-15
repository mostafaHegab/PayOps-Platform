import { Fragment } from 'react';
import { DateRangePicker } from '../../components/filters/DateRangePicker';
import { SelectField, TextField } from '../../components/filters/fields';
import { FilterMenu } from '../../components/filters/FilterMenu';
import { Button } from '../../components/ui/Button';
import { PageHeader } from '../../components/ui/PageHeader';
import { readDateRange, toTimes } from '../../lib/dateRange';
import { useUrlFilters } from '../../lib/useUrlFilters';
import { ledgerCurrencies, ledgerOperations } from './accounts';
import { LedgerTransactionsResults } from './LedgerTransactionsResults';
import { LedgerTransactionsStats } from './LedgerTransactionsStats';

/** The transactions of every merchant, at /dashboard/ledger-accounts/transactions. */
export function LedgerTransactionsPage() {
  const { params, key, update } = useUrlFilters();
  const range = readDateRange(params, 'today');
  const times = toTimes(range);
  const filter = (name: string) => params.get(name) ?? undefined;
  const menuFilters = {
    merchantId: filter('merchantId'),
    provider: filter('provider'),
    eventId: filter('eventId'),
    providerTransactionId: filter('providerTransactionId'),
    operation: filter('operation'),
    currency: filter('currency'),
  };

  const filters = { ...menuFilters, createdFrom: times.from, createdTo: times.to };

  return (
    <>
      <PageHeader
        title="Transactions"
        description="The ledger transactions of every merchant, newest first."
      >
        <DateRangePicker value={range} onChange={update} />
        <FilterMenu count={Object.values(menuFilters).filter(Boolean).length} onApply={update}>
          <TextField label="Merchant ID" name="merchantId" value={params.get('merchantId')} />
          <TextField label="Provider" name="provider" value={params.get('provider')} />
          <TextField label="Event ID" name="eventId" value={params.get('eventId')} />
          <TextField
            label="Provider transaction ID"
            name="providerTransactionId"
            value={params.get('providerTransactionId')}
          />
          <SelectField
            label="Operation"
            name="operation"
            value={params.get('operation')}
            options={ledgerOperations}
          />
          <SelectField
            label="Currency"
            name="currency"
            value={params.get('currency')}
            options={ledgerCurrencies}
          />
        </FilterMenu>
        <Button onClick={() => update({})}>Refresh</Button>
      </PageHeader>

      {/* A new key, after a filter or Refresh, makes both load again. */}
      <Fragment key={key}>
        <LedgerTransactionsStats initialFilters={filters} />
        <LedgerTransactionsResults initialFilters={filters} showMerchant />
      </Fragment>
    </>
  );
}
