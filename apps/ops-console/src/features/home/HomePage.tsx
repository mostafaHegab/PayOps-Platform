import { DateRangePicker } from '../../components/filters/DateRangePicker';
import { Button } from '../../components/ui/Button';
import { PageHeader } from '../../components/ui/PageHeader';
import { useI18n } from '../../i18n';
import { readDateRange } from '../../lib/dateRange';
import { useUrlFilters } from '../../lib/useUrlFilters';
import styles from './HomePage.module.css';
import { HomeStats } from './HomeStats';

/** The dashboard's home page, at /dashboard: the statistics of both services. */
export function HomePage() {
  const { t } = useI18n();
  const { params, key, update } = useUrlFilters();
  const range = readDateRange(params, '7d');

  return (
    <>
      <section className={styles.welcome}>
        <PageHeader title={t.home.title} description={t.home.description}>
          <DateRangePicker value={range} onChange={update} />
          <Button onClick={() => update({})}>{t.common.refresh}</Button>
        </PageHeader>
      </section>

      <HomeStats key={key} initialRange={range} />
    </>
  );
}
