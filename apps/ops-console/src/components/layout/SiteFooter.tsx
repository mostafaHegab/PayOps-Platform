import styles from './SiteFooter.module.css';

/**
 * The bottom bar: what this is, and the synthetic-data notice.
 */
export function SiteFooter() {
  return (
    <footer className={styles.footer}>
      <div className={styles.inner}>
        <p>
          <strong className={styles.name}>PayOps Platform</strong> · a simulated payments-operations
          platform.
        </p>
        <p className={styles.notice}>Synthetic data only: no real customers, cards or accounts.</p>
        <p className={styles.copyright}>© {new Date().getFullYear()} PayOps</p>
      </div>
    </footer>
  );
}
