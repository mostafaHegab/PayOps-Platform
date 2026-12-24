import { Fragment } from 'react';
import { DateRangePicker } from '../../components/filters/DateRangePicker';
import { SelectField, TextField } from '../../components/filters/fields';
import { FilterMenu } from '../../components/filters/FilterMenu';
import { Button } from '../../components/ui/Button';
import { PageHeader } from '../../components/ui/PageHeader';
import { useI18n } from '../../i18n';
import { readDateRange, toTimes } from '../../lib/dateRange';
import { useUrlFilters } from '../../lib/useUrlFilters';
import { ledgerCurrencies, ledgerOperations } from './accounts';
import { LedgerTransactionsResults } from './LedgerTransactionsResults';
import { LedgerTransactionsStats } from './LedgerTransactionsStats';

/** The transactions of every merchant, at /dashboard/ledger-accounts/transactions. */
export function LedgerTransactionsPage() {
  const { t } = useI18n();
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
      <PageHeader title={t.ledger.transactionsTitle} description={t.ledger.transactionsDescription}>
        <DateRangePicker value={range} onChange={update} />
        <FilterMenu count={Object.values(menuFilters).filter(Boolean).length} onApply={update}>
          <TextField
            label={t.fields.merchantId}
            name="merchantId"
            value={params.get('merchantId')}
          />
          <TextField label={t.fields.provider} name="provider" value={params.get('provider')} />
          <TextField label={t.fields.eventId} name="eventId" value={params.get('eventId')} />
          <TextField
            label={t.fields.providerTransactionId}
            name="providerTransactionId"
            value={params.get('providerTransactionId')}
          />
          <SelectField
            label={t.fields.operation}
            name="operation"
            value={params.get('operation')}
            options={ledgerOperations}
            labels={t.operations}
          />
          <SelectField
            label={t.fields.currency}
            name="currency"
            value={params.get('currency')}
            options={ledgerCurrencies}
          />
        </FilterMenu>
        <Button onClick={() => update({})}>{t.common.refresh}</Button>
      </PageHeader>

      {/* A new key, after a filter or Refresh, makes both load again. */}
      <Fragment key={key}>
        <LedgerTransactionsStats initialFilters={filters} />
        <LedgerTransactionsResults initialFilters={filters} showMerchant />
      </Fragment>
    </>
  );
}
