import { useLocation, useNavigate } from 'react-router';
import { DateRangePicker } from '../../components/filters/DateRangePicker';
import { SelectField, TextField } from '../../components/filters/fields';
import { FilterMenu } from '../../components/filters/FilterMenu';
import { Button } from '../../components/ui/Button';
import { PageHeader } from '../../components/ui/PageHeader';
import { useI18n } from '../../i18n';
import { readDateRange, toTimes } from '../../lib/dateRange';
import { useUrlFilters } from '../../lib/useUrlFilters';
import { webhookOperations, webhookStatuses } from './options';
import { WebhookEventsResults } from './WebhookEventsResults';

const sources = ['provider', 'manual'];

/** The webhook events page: the filters, the statistics and the list. */
export function WebhookEventsPage() {
  const { t } = useI18n();
  const { params, key, update } = useUrlFilters();
  const { search } = useLocation();
  const navigate = useNavigate();
  // Not "All time" by default: the statistics count every event in the range.
  const range = readDateRange(params, '7d');
  const times = toTimes(range);
  // undefined, not null, for a filter that isn't set: axios leaves it out of the request.
  const filter = (name: string) => params.get(name) ?? undefined;
  const menuFilters = {
    provider: filter('provider'),
    merchantId: filter('merchantId'),
    transactionId: filter('transactionId'),
    operation: filter('operation'),
    status: filter('status'),
    source: filter('source'),
  };

  return (
    <>
      <PageHeader title={t.webhooks.title} description={t.webhooks.description}>
        <DateRangePicker value={range} onChange={update} />
        <FilterMenu count={Object.values(menuFilters).filter(Boolean).length} onApply={update}>
          <TextField label={t.fields.provider} name="provider" value={params.get('provider')} />
          <TextField
            label={t.fields.merchantId}
            name="merchantId"
            value={params.get('merchantId')}
          />
          <TextField
            label={t.fields.transactionId}
            name="transactionId"
            value={params.get('transactionId')}
          />
          <SelectField
            label={t.fields.operation}
            name="operation"
            value={params.get('operation')}
            options={webhookOperations}
            labels={t.operations}
          />
          <SelectField
            label={t.fields.status}
            name="status"
            value={params.get('status')}
            options={webhookStatuses}
            labels={t.statuses}
          />
          <SelectField
            label={t.fields.source}
            name="source"
            value={params.get('source')}
            options={sources}
            labels={t.sources}
          />
        </FilterMenu>
        <Button onClick={() => update({})}>{t.common.refresh}</Button>
        {/* `state` tells the form which filters to go back to. */}
        <Button
          variant="primary"
          onClick={() => void navigate('/webhook-events/new', { state: { search } })}
        >
          {t.webhooks.publishEvent}
        </Button>
      </PageHeader>

      <WebhookEventsResults
        key={key}
        initialFilters={{ ...menuFilters, receivedFrom: times.from, receivedTo: times.to }}
      />
    </>
  );
}
