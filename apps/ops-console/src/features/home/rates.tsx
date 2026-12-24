import { useEffect, useState } from 'react';
import { StatCard } from '../../components/ui/StatCards';
import { useI18n } from '../../i18n';
import {
  getLedgerTransactionStats,
  type LedgerFilters,
  type LedgerTransactionStats,
} from '../ledger-accounts/api';
import {
  getWebhookEventStats,
  type WebhookEventFilters,
  type WebhookEventStats,
} from '../webhook-events/api';

interface RateCardProps {
  label: string;
  tone: 'teal' | 'amber' | 'red';
  /** undefined while loading. */
  part?: number;
  total?: number;
  /** The two numbers in words. */
  describe: (part: string, total: string) => string;
  /** Shown when `total` is 0. */
  none: string;
  failed: boolean;
}

/** One rate, with the two numbers it comes from. */
function RateCard({ label, tone, part, total, describe, none, failed }: RateCardProps) {
  const { t, formatNumber, formatPercent } = useI18n();
  if (failed) {
    return <StatCard label={label} tone={tone} value="–" note={t.common.couldNotLoad} />;
  }
  if (part === undefined || total === undefined) {
    return <StatCard label={label} tone={tone} value="…" />;
  }
  return (
    <StatCard
      label={label}
      tone={tone}
      value={total > 0 ? formatPercent(part / total) : '–'}
      note={total > 0 ? describe(formatNumber(part), formatNumber(total)) : none}
    />
  );
}

/** Succeeded events out of the finished ones: a pending event can still go either way. */
export function PaymentSuccessRate({ filters }: { filters: WebhookEventFilters }) {
  const { t } = useI18n();
  const [stats, setStats] = useState<WebhookEventStats>();
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    getWebhookEventStats(filters)
      .then(setStats)
      .catch(() => setFailed(true)); // the Webhook Events cards below show the reason
  }, [filters]);

  return (
    <RateCard
      label={t.home.successRate}
      tone="teal"
      part={stats?.succeeded}
      total={stats && stats.succeeded + stats.failed}
      describe={t.home.ofFinishedEvents}
      none={t.home.noFinishedEvents}
      failed={failed}
    />
  );
}

/**
 * Refunds and chargebacks for every payment taken (a purchase or a capture). They count
 * transactions, not money, so different currencies can be taken together.
 */
export function LedgerRates({ filters }: { filters: LedgerFilters }) {
  const { t } = useI18n();
  const [stats, setStats] = useState<LedgerTransactionStats>();
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    getLedgerTransactionStats(filters)
      .then(setStats)
      .catch(() => setFailed(true)); // the Transactions cards below show the reason
  }, [filters]);

  const count = (...operations: string[]) =>
    stats?.totals
      .filter((total) => operations.includes(total.operation))
      .reduce((sum, total) => sum + total.transactions, 0);
  const payments = count('purchase', 'capture');

  return (
    <>
      <RateCard
        label={t.home.refundRate}
        tone="amber"
        part={count('refund')}
        total={payments}
        describe={t.home.ofPayments}
        none={t.home.noPayments}
        failed={failed}
      />
      <RateCard
        label={t.home.chargebackRate}
        tone="red"
        part={count('chargeback')}
        total={payments}
        describe={t.home.ofPayments}
        none={t.home.noPayments}
        failed={failed}
      />
    </>
  );
}
