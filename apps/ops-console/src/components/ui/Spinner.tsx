import { useI18n } from '../../i18n';
import styles from './Spinner.module.css';

/** A loading circle. Screen readers announce it as "Loading", in the current language. */
export function Spinner() {
  const { t } = useI18n();
  return <div className={styles.spinner} role="status" aria-label={t.common.loading} />;
}
