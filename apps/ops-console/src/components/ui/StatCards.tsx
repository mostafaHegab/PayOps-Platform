import type { ReactNode } from 'react';
import { useI18n } from '../../i18n';
import styles from './StatCards.module.css';

/** A row of statistics: StatCard elements. */
export function StatCards({ children }: { children: ReactNode }) {
  return <dl className={styles.cards}>{children}</dl>;
}

interface StatCardProps {
  label: string;
  tone: 'blue' | 'teal' | 'red' | 'amber' | 'violet';
  /** The number, or a few lines of them. */
  value: ReactNode;
  /** A small line below the value. */
  note?: ReactNode;
}

/** One statistic. */
export function StatCard({ label, tone, value, note }: StatCardProps) {
  return (
    <div className={`${styles.card} ${styles[tone]}`}>
      <dt>{label}</dt>
      <dd className={styles.value}>{value}</dd>
      <dd className={styles.note}>{note}</dd>
    </div>
  );
}

/** Shown in place of the cards when their request failed. */
export function StatsError({ message }: { message: string }) {
  const { t } = useI18n();
  return <p className={styles.error}>{t.common.couldNotLoadStats(message)}</p>;
}
