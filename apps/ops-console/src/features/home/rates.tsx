import { useEffect, useState } from 'react';
import { StatCard } from '../../components/ui/StatCards';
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

const number = new Intl.NumberFormat('en-US');
const percent = new Intl.NumberFormat('en-US', { style: 'percent', maximumFractionDigits: 1 });

interface RateCardProps {
  label: string;
  tone: 'teal' | 'amber' | 'red';
  /** undefined while loading. */
  part?: number;
  total?: number;
  /** What `total` counts. */
  unit: string;
  failed: boolean;
}

/** One rate, with the two numbers it comes from. */
function RateCard({ label, tone, part, total, unit, failed }: RateCardProps) {
  if (failed) {
    return <StatCard label={label} tone={tone} value="–" note="Could not load" />;
  }
  if (part === undefined || total === undefined) {
    return <StatCard label={label} tone={tone} value="…" />;
  }
  return (
    <StatCard
      label={label}
      tone={tone}
      value={total > 0 ? percent.format(part / total) : '–'}
      note={total > 0 ? `${number.format(part)} of ${number.format(total)} ${unit}` : `No ${unit}`}
    />
  );
}

/** Succeeded events out of the finished ones: a pending event can still go either way. */
export function PaymentSuccessRate({ filters }: { filters: WebhookEventFilters }) {
  const [stats, setStats] = useState<WebhookEventStats>();
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    getWebhookEventStats(filters)
      .then(setStats)
      .catch(() => setFailed(true)); // the Webhook Events cards below show the reason
  }, [filters]);

  return (
    <RateCard
      label="Success rate"
      tone="teal"
      part={stats?.succeeded}
      total={stats && stats.succeeded + stats.failed}
      unit="finished events"
      failed={failed}
    />
  );
}

/**
 * Refunds and chargebacks for every payment taken (a purchase or a capture). They count
 * transactions, not money, so different currencies can be taken together.
 */
export function LedgerRates({ filters }: { filters: LedgerFilters }) {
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
        label="Refund rate"
        tone="amber"
        part={count('refund')}
        total={payments}
        unit="payments"
        failed={failed}
      />
      <RateCard
        label="Chargeback rate"
        tone="red"
        part={count('chargeback')}
        total={payments}
        unit="payments"
        failed={failed}
      />
    </>
  );
}
