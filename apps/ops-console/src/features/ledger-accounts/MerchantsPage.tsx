import { DateRangePicker } from '../../components/filters/DateRangePicker';
import { SelectField, TextField } from '../../components/filters/fields';
import { FilterMenu } from '../../components/filters/FilterMenu';
import { Button } from '../../components/ui/Button';
import { PageHeader } from '../../components/ui/PageHeader';
import { useI18n } from '../../i18n';
import { readDateRange, toTimes } from '../../lib/dateRange';
import { useUrlFilters } from '../../lib/useUrlFilters';
import { ledgerCurrencies } from './accounts';
import { MerchantsResults } from './MerchantsResults';

/** The merchants page, at /dashboard/ledger-accounts/merchants. */
export function MerchantsPage() {
  const { t } = useI18n();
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
      <PageHeader title={t.ledger.merchantsTitle} description={t.ledger.merchantsDescription}>
        <DateRangePicker value={range} onChange={update} />
        <FilterMenu count={Object.values(menuFilters).filter(Boolean).length} onApply={update}>
          <TextField
            label={t.fields.merchantId}
            name="merchantId"
            value={params.get('merchantId')}
          />
          <SelectField
            label={t.fields.type}
            name="type"
            value={params.get('type')}
            options={Object.keys(t.ledger.accountNames)}
            labels={t.ledger.accountNames}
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

      <MerchantsResults
        key={key}
        initialFilters={{ ...menuFilters, createdFrom: times.from, createdTo: times.to }}
      />
    </>
  );
}
