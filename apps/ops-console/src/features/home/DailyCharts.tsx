import { useEffect, useState } from 'react';
import { Card } from '../../components/ui/Card';
import type { IconName } from '../../components/ui/Icon';
import { DailyChart, type ChartUnit, type DailyCount } from '../../components/ui/DailyChart';
import { useI18n } from '../../i18n';
import { getErrorMessage } from '../../lib/api';
import type { ChartDays } from '../../lib/chartDays';
import { getDailyLedgerTransactions } from '../ledger-accounts/api';
import { getDailyWebhookEvents } from '../webhook-events/api';
import styles from './HomePage.module.css';

// Outside the component, so that they are the same functions on every render: the effect
// below would take a new one for a change, and load again.
const loadEvents = (from: string, to: string) =>
  getDailyWebhookEvents({ receivedFrom: from, receivedTo: to });
const loadTransactions = (from: string, to: string) =>
  getDailyLedgerTransactions({ createdFrom: from, createdTo: to });

/**
 * Events and transactions per day. Two charts, not one: on the same scale, the smaller of the
 * two could be too low to read.
 */
export function DailyCharts({ chartDays }: { chartDays: ChartDays }) {
  const { t } = useI18n();
  return (
    <div className={styles.charts}>
      <ChartCard
        icon="inbox"
        title={t.home.eventsPerDay}
        unit="events"
        chartDays={chartDays}
        load={loadEvents}
      />
      <ChartCard
        icon="ledger"
        title={t.home.transactionsPerDay}
        unit="transactions"
        chartDays={chartDays}
        load={loadTransactions}
      />
    </div>
  );
}

interface ChartCardProps {
  icon: IconName;
  title: string;
  unit: ChartUnit;
  chartDays: ChartDays;
  load: (from: string, to: string) => Promise<DailyCount[]>;
}

/** One chart with its own request, so that one service being down leaves the other's chart. */
function ChartCard({ icon, title, unit, chartDays, load }: ChartCardProps) {
  const { t } = useI18n();
  const { days, from, to } = chartDays;
  const [counts, setCounts] = useState<DailyCount[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    load(from, to)
      .then(setCounts)
      .catch((err: unknown) => setError(getErrorMessage(err)));
  }, [load, from, to]);

  return (
    <Card icon={icon} title={title}>
      {error ? (
        <p className={styles.chartError}>{t.home.couldNotLoadChart(error)}</p>
      ) : !counts ? (
        <p className={styles.chartMessage}>{t.common.loadingText}</p>
      ) : counts.length === 0 ? (
        <p className={styles.chartMessage}>{t.chart.units[unit].none}</p>
      ) : (
        <DailyChart title={title} unit={unit} data={withEmptyDays(days, counts)} />
      )}
    </Card>
  );
}

/** The API leaves out the days without any; the chart must show them as 0. */
function withEmptyDays(days: string[], counts: DailyCount[]): DailyCount[] {
  const countOf = new Map(counts.map(({ day, count }) => [day, count]));
  return days.map((day) => ({ day, count: countOf.get(day) ?? 0 }));
}
