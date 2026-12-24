import { useState, type FormEvent, type ReactNode } from 'react';
import { useI18n } from '../../i18n';
import { Button } from '../ui/Button';
import styles from './filters.module.css';

interface FilterMenuProps {
  /** How many filters are active, shown on the button. */
  count: number;
  /** Gets every field of the form by name; '' for an empty one. */
  onApply: (values: Record<string, string>) => void;
  /** The fields: TextField and SelectField. */
  children: ReactNode;
}

/** The Filters button, and the panel it opens. Nothing is sent until Apply (or Enter). */
export function FilterMenu({ count, onApply, children }: FilterMenuProps) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); // the browser would reload the page
    const values: Record<string, string> = {};
    new FormData(event.currentTarget).forEach((value, name) => {
      values[name] = String(value).trim();
    });
    setOpen(false);
    onApply(values);
  }

  function handleClear(event: FormEvent<HTMLFormElement>) {
    const values: Record<string, string> = {};
    new FormData(event.currentTarget).forEach((_, name) => {
      values[name] = '';
    });
    setOpen(false);
    onApply(values);
  }

  return (
    <div onKeyDown={(event) => event.key === 'Escape' && setOpen(false)}>
      <Button aria-expanded={open} onClick={() => setOpen(!open)}>
        {t.filters.title}
        {count > 0 && ` (${count})`}
      </Button>
      {open && (
        <>
          {/* Covers the page, so a click anywhere outside the panel closes it. */}
          <div className={styles.backdrop} onClick={() => setOpen(false)} />
          <form className={styles.panel} onSubmit={handleSubmit} onReset={handleClear}>
            {children}
            <div className={styles.actions}>
              <Button type="reset">{t.filters.clear}</Button>
              <Button type="submit" variant="primary">
                {t.filters.apply}
              </Button>
            </div>
          </form>
        </>
      )}
    </div>
  );
}
