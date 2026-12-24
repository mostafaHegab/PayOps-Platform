import { Fragment } from 'react';
import { Link, useLocation, useParams } from 'react-router';
import { DateRangePicker } from '../../components/filters/DateRangePicker';
import { SelectField } from '../../components/filters/fields';
import { FilterMenu } from '../../components/filters/FilterMenu';
import { Button } from '../../components/ui/Button';
import cardStyles from '../../components/ui/Card.module.css';
import { PageHeader } from '../../components/ui/PageHeader';
import { useI18n } from '../../i18n';
import { readDateRange, toTimes } from '../../lib/dateRange';
import { useUrlFilters } from '../../lib/useUrlFilters';
import { ledgerCurrencies, ledgerOperations } from './accounts';
import { LedgerTransactionsResults } from './LedgerTransactionsResults';
import { MerchantBalances } from './MerchantBalances';

/**
 * The page of one merchant, at /dashboard/ledger-accounts/merchants/:merchantId: its current
 * balances and its transactions. The filters are for the transactions.
 */
export function MerchantPage() {
  const { t } = useI18n();
  // The :merchantId part of the URL. The route always has one; '' only satisfies TypeScript.
  const { merchantId = '' } = useParams();
  // Set by the link in the table; null when the page was opened from its URL.
  const state = useLocation().state as { search?: string } | null;
  const { params, key, update } = useUrlFilters();
  const range = readDateRange(params, 'all');
  const times = toTimes(range);
  const menuFilters = {
    operation: params.get('operation') ?? undefined,
    currency: params.get('currency') ?? undefined,
  };

  return (
    <>
      <Link className={cardStyles.back} to={`/ledger-accounts/merchants${state?.search ?? ''}`}>
        {t.ledger.backToMerchants}
      </Link>

      <PageHeader title={merchantId} description={t.ledger.merchantDescription}>
        <DateRangePicker value={range} onChange={update} />
        <FilterMenu count={Object.values(menuFilters).filter(Boolean).length} onApply={update}>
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
        <MerchantBalances merchantId={merchantId} />
        <h2>{t.ledger.transactionsTitle}</h2>
        <LedgerTransactionsResults
          initialFilters={{
            ...menuFilters,
            merchantId,
            createdFrom: times.from,
            createdTo: times.to,
          }}
          showMerchant={false}
        />
      </Fragment>
    </>
  );
}
