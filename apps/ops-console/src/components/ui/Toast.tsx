import { useI18n } from '../../i18n';
import styles from './Toast.module.css';

interface ToastProps {
  kind: 'success' | 'error';
  message: string;
  /** Called by the close button. Leave it out when the page has nothing else to show. */
  onClose?: () => void;
}

/** A message over the page, at the top under the header. It stays until closed. */
export function Toast({ kind, message, onClose }: ToastProps) {
  const { t } = useI18n();
  return (
    // Screen readers read an "alert" out immediately, and a "status" when they are idle.
    <div className={`${styles.toast} ${styles[kind]}`} role={kind === 'error' ? 'alert' : 'status'}>
      <p>{message}</p>
      {onClose && (
        <button
          type="button"
          className={styles.close}
          aria-label={t.common.closeMessage}
          onClick={onClose}
        >
          ×
        </button>
      )}
    </div>
  );
}
