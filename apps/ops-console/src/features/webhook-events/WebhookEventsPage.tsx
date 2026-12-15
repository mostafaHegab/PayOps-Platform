import { useLocation, useNavigate } from 'react-router';
import { DateRangePicker } from '../../components/filters/DateRangePicker';
import { SelectField, TextField } from '../../components/filters/fields';
import { FilterMenu } from '../../components/filters/FilterMenu';
import { Button } from '../../components/ui/Button';
import { PageHeader } from '../../components/ui/PageHeader';
import { readDateRange, toTimes } from '../../lib/dateRange';
import { useUrlFilters } from '../../lib/useUrlFilters';
import { webhookOperations, webhookStatuses } from './options';
import { WebhookEventsResults } from './WebhookEventsResults';

const sources = ['provider', 'manual'];

/** The webhook events page: the filters, the statistics and the list. */
export function WebhookEventsPage() {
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
      <PageHeader title="Webhook Events" description="What payment providers sent us.">
        <DateRangePicker value={range} onChange={update} />
        <FilterMenu count={Object.values(menuFilters).filter(Boolean).length} onApply={update}>
          <TextField label="Provider" name="provider" value={params.get('provider')} />
          <TextField label="Merchant ID" name="merchantId" value={params.get('merchantId')} />
          <TextField
            label="Transaction ID"
            name="transactionId"
            value={params.get('transactionId')}
          />
          <SelectField
            label="Operation"
            name="operation"
            value={params.get('operation')}
            options={webhookOperations}
          />
          <SelectField
            label="Status"
            name="status"
            value={params.get('status')}
            options={webhookStatuses}
          />
          <SelectField
            label="Source"
            name="source"
            value={params.get('source')}
            options={sources}
          />
        </FilterMenu>
        <Button onClick={() => update({})}>Refresh</Button>
        {/* `state` tells the form which filters to go back to. */}
        <Button
          variant="primary"
          onClick={() => void navigate('/webhook-events/new', { state: { search } })}
        >
          Publish Event
        </Button>
      </PageHeader>

      <WebhookEventsResults
        key={key}
        initialFilters={{ ...menuFilters, receivedFrom: times.from, receivedTo: times.to }}
      />
    </>
  );
}
