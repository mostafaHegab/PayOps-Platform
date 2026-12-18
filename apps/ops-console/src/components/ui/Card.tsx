import type { ReactNode } from 'react';
import styles from './Card.module.css';
import { Icon, type IconName } from './Icon';

interface CardProps {
  icon: IconName;
  title: string;
  /** Takes the full width of a grid of cards. */
  wide?: boolean;
  children: ReactNode;
}

/** A box with an icon and a heading. */
export function Card({ icon, title, wide = false, children }: CardProps) {
  return (
    <section className={`${styles.card} ${wide ? styles.wide : ''}`}>
      <h2 className={styles.title}>
        <span className={styles.icon}>
          <Icon name={icon} size={18} />
        </span>
        {title}
      </h2>
      {children}
    </section>
  );
}

/** One label and its value. Goes inside a <dl>. */
export function Field({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className={styles.field}>
      <dt>{label}</dt>
      <dd>{value}</dd>
    </div>
  );
}
