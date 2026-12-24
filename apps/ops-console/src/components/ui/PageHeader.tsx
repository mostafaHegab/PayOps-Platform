import type { ReactNode } from 'react';
import styles from './PageHeader.module.css';

interface PageHeaderProps {
  title: string;
  description: string;
  /** The toolbar, at the end of the row (below the title on narrow screens). */
  children: ReactNode;
}

/** The top of a page: its title, then its filters and buttons at the other end. */
export function PageHeader({ title, description, children }: PageHeaderProps) {
  return (
    <div className={styles.header}>
      <div>
        <h1>{title}</h1>
        <p>{description}</p>
      </div>
      <div className={styles.toolbar}>{children}</div>
    </div>
  );
}
