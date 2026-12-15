import { DateRangePicker } from '../../components/filters/DateRangePicker';
import { SelectField, TextField } from '../../components/filters/fields';
import { FilterMenu } from '../../components/filters/FilterMenu';
import { Button } from '../../components/ui/Button';
import { PageHeader } from '../../components/ui/PageHeader';
import { readDateRange, toTimes } from '../../lib/dateRange';
import { useUrlFilters } from '../../lib/useUrlFilters';
import { accountNames, ledgerCurrencies } from './accounts';
import { MerchantsResults } from './MerchantsResults';

/** The merchants page, at /dashboard/ledger-accounts/merchants. */
export function MerchantsPage() {
  const { params, key, update } = useUrlFilters();
  const range = readDateRange(params, 'all');
  const times = toTimes(range);
  const menuFilters = {
    merchantId: params.get('merchantId') ?? undefined,
    type: params.get('type') ?? undefined,
    currency: params.get('currency') ?? undefined,
  };

  return (
    <>
      <PageHeader
        title="Merchants"
        description="The current balances of every merchant. The dates are when its accounts were created."
      >
        <DateRangePicker value={range} onChange={update} />
        <FilterMenu count={Object.values(menuFilters).filter(Boolean).length} onApply={update}>
          <TextField label="Merchant ID" name="merchantId" value={params.get('merchantId')} />
          <SelectField
            label="Type"
            name="type"
            value={params.get('type')}
            options={Object.keys(accountNames)}
            labels={accountNames}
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

      <MerchantsResults
        key={key}
        initialFilters={{ ...menuFilters, createdFrom: times.from, createdTo: times.to }}
      />
    </>
  );
}
