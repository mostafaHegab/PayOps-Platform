import { useEffect, useRef } from 'react';
import { useI18n } from '../../i18n';
import { Button } from './Button';
import styles from './ConfirmDialog.module.css';

interface ConfirmDialogProps {
  title: string;
  message: string;
  confirmLabel: string;
  /** Makes the confirm button red, for what can't be undone. */
  danger?: boolean;
  onConfirm: () => void;
  /** Called whenever it closes: Cancel, Escape, or after confirming. */
  onClose: () => void;
}

/** A question in the middle of the screen. Render it to open it. */
export function ConfirmDialog({
  title,
  message,
  confirmLabel,
  danger = false,
  onConfirm,
  onClose,
}: ConfirmDialogProps) {
  const { t } = useI18n();
  const dialogRef = useRef<HTMLDialogElement>(null);

  // showModal is the browser's own modal: centred, Escape closes it, and the page behind it
  // can't be used. It focuses the first button, Cancel, so Enter alone confirms nothing.
  useEffect(() => {
    dialogRef.current?.showModal();
  }, []);

  function handleConfirm() {
    dialogRef.current?.close();
    onConfirm();
  }

  return (
    <dialog
      ref={dialogRef}
      className={styles.dialog}
      aria-labelledby="confirm-title"
      aria-describedby="confirm-message"
      onClose={onClose}
    >
      <h2 id="confirm-title">{title}</h2>
      <p id="confirm-message">{message}</p>
      <div className={styles.actions}>
        <Button onClick={() => dialogRef.current?.close()}>{t.common.cancel}</Button>
        <Button variant={danger ? 'danger' : 'primary'} onClick={handleConfirm}>
          {confirmLabel}
        </Button>
      </div>
    </dialog>
  );
}
