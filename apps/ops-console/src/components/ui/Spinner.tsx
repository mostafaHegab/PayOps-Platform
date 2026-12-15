import styles from './Spinner.module.css';

/** A loading circle. Screen readers announce it as "Loading". */
export function Spinner() {
  return <div className={styles.spinner} role="status" aria-label="Loading" />;
}
