import { DateRangePicker } from '../../components/filters/DateRangePicker';
import { SelectField, TextField } from '../../components/filters/fields';
import { FilterMenu } from '../../components/filters/FilterMenu';
import { Button } from '../../components/ui/Button';
import { PageHeader } from '../../components/ui/PageHeader';
import { readDateRange, toTimes } from '../../lib/dateRange';
import { useUrlFilters } from '../../lib/useUrlFilters';
import { DeadLettersResults } from './DeadLettersResults';

const statuses = ['pending', 'requeued'];

/** The dead letters, at /dashboard/ledger-accounts/dead-letter. */
export function DeadLettersPage() {
  const { params, key, update } = useUrlFilters();
  // All time by default: an old message that still waits must not be hidden.
  const range = readDateRange(params, 'all');
  const times = toTimes(range);
  const menuFilters = {
    messageId: params.get('messageId') ?? undefined,
    status: params.get('status') ?? undefined,
  };

  return (
    <>
      <PageHeader
        title="Dead Letter"
        description="Messages the ledger could not process, newest first."
      >
        <DateRangePicker value={range} onChange={update} />
        <FilterMenu count={Object.values(menuFilters).filter(Boolean).length} onApply={update}>
          <TextField label="Message ID" name="messageId" value={params.get('messageId')} />
          <SelectField
            label="Status"
            name="status"
            value={params.get('status')}
            options={statuses}
          />
        </FilterMenu>
        <Button onClick={() => update({})}>Refresh</Button>
      </PageHeader>

      <DeadLettersResults
        key={key}
        initialFilters={{
          ...menuFilters,
          deadLetteredFrom: times.from,
          deadLetteredTo: times.to,
        }}
      />
    </>
  );
}
