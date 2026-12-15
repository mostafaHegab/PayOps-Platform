import { DateRangePicker } from '../../components/filters/DateRangePicker';
import { Button } from '../../components/ui/Button';
import { PageHeader } from '../../components/ui/PageHeader';
import { readDateRange } from '../../lib/dateRange';
import { useUrlFilters } from '../../lib/useUrlFilters';
import styles from './HomePage.module.css';
import { HomeStats } from './HomeStats';

/** The dashboard's home page, at /dashboard: the statistics of both services. */
export function HomePage() {
  const { params, key, update } = useUrlFilters();
  const range = readDateRange(params, '7d');

  return (
    <>
      <section className={styles.welcome}>
        <PageHeader
          title="Welcome to PayOps"
          description="Follow every payment event, from the provider's webhook to the ledger."
        >
          <DateRangePicker value={range} onChange={update} />
          <Button onClick={() => update({})}>Refresh</Button>
        </PageHeader>
      </section>

      <HomeStats key={key} initialRange={range} />
    </>
  );
}
