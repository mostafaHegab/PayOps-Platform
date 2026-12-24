import { useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { Icon } from '../../components/ui/Icon';
import { StatCards } from '../../components/ui/StatCards';
import { useI18n } from '../../i18n';
import { MAX_CHART_DAYS, toChartDays } from '../../lib/chartDays';
import { toTimes, type DateRange } from '../../lib/dateRange';
import { DeadLettersStats } from '../dead-letters/DeadLettersStats';
import { LedgerTransactionsStats } from '../ledger-accounts/LedgerTransactionsStats';
import { MerchantsStats } from '../ledger-accounts/MerchantsStats';
import { WebhookEventsStats } from '../webhook-events/WebhookEventsStats';
import { DailyCharts } from './DailyCharts';
import styles from './HomePage.module.css';
import { LedgerRates, PaymentSuccessRate } from './rates';

// Balances and dead letters are about now, so they ignore the chosen dates. Outside the
// component: a new object on every render would make the cards load again and again.
const noFilters = {};

/**
 * Every statistic on the home page. The cards are the ones of the other pages, so the numbers
 * are the same. Each block sends its own request: when one service is down, the other's
 * numbers still show. The page gives it a new `key` for new dates.
 */
export function HomeStats({ initialRange }: { initialRange: DateRange }) {
  const { t } = useI18n();
  // Kept in state, for the same reason as noFilters.
  const [{ webhookFilters, ledgerFilters, chartDays }] = useState(() => {
    const { from, to } = toTimes(initialRange);
    return {
      webhookFilters: { receivedFrom: from, receivedTo: to },
      ledgerFilters: { createdFrom: from, createdTo: to },
      chartDays: toChartDays(initialRange),
    };
  });

  const { preset, from, to } = initialRange;
  const dates = preset === 'custom' ? `${from} – ${to}` : t.filters.presets[preset];
  // The linked page opens on the same dates.
  const search = `?${new URLSearchParams(
    preset === 'custom' ? { range: preset, from, to } : { range: preset },
  ).toString()}`;

  return (
    <>
      <Section title={t.home.keyRates} note={dates}>
        <StatCards>
          <PaymentSuccessRate filters={webhookFilters} />
          <LedgerRates filters={ledgerFilters} />
        </StatCards>
      </Section>

      {/* One day would be a single bar: the cards below already show that number. */}
      {chartDays.days.length > 1 && (
        <Section
          title={t.home.perDay}
          note={chartDays.cut ? t.home.latestDays(MAX_CHART_DAYS) : dates}
        >
          <DailyCharts chartDays={chartDays} />
        </Section>
      )}

      <Section title={t.webhooks.title} note={dates} to={`/webhook-events${search}`}>
        <WebhookEventsStats filters={webhookFilters} />
      </Section>

      <Section
        title={t.ledger.transactionsTitle}
        note={dates}
        to={`/ledger-accounts/transactions${search}`}
      >
        <LedgerTransactionsStats initialFilters={ledgerFilters} />
      </Section>

      <Section
        title={t.ledger.merchantsTitle}
        note={t.home.currentBalances}
        to="/ledger-accounts/merchants"
      >
        <MerchantsStats filters={noFilters} />
      </Section>

      <Section title={t.deadLetters.title} note={t.home.allTime} to="/ledger-accounts/dead-letter">
        <DeadLettersStats filters={noFilters} />
      </Section>
    </>
  );
}

interface SectionProps {
  title: string;
  /** What the numbers cover. */
  note: string;
  /** The page with the details. */
  to?: string;
  children: ReactNode;
}

function Section({ title, note, to, children }: SectionProps) {
  const { t } = useI18n();
  return (
    <section className={styles.section}>
      <div className={styles.heading}>
        <h2>{title}</h2>
        <span>{note}</span>
        {to && (
          <Link className={styles.link} to={to} aria-label={t.home.view(title)}>
            {t.home.viewAll} <Icon name="arrow" size={16} />
          </Link>
        )}
      </div>
      {children}
    </section>
  );
}
