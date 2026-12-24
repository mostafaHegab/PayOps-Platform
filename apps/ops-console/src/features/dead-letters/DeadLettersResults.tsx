import { useEffect, useState } from 'react';
import { Button } from '../../components/ui/Button';
import { Spinner } from '../../components/ui/Spinner';
import { Toast } from '../../components/ui/Toast';
import { useI18n } from '../../i18n';
import { getErrorMessage } from '../../lib/api';
import { getDeadLetters, type DeadLetter, type DeadLetterFilters } from './api';
import styles from './deadLetters.module.css';
import { DeadLettersStats } from './DeadLettersStats';
import { DeadLettersTable } from './DeadLettersTable';

/**
 * The statistics and the list for one set of filters. The page gives it a new `key` for new
 * filters, so here they never change.
 */
export function DeadLettersResults({ initialFilters }: { initialFilters: DeadLetterFilters }) {
  const { t } = useI18n();
  // Kept in state: the page builds a new object on every render, and the effect below would
  // take each one for a change.
  const [filters] = useState(initialFilters);
  const [deadLetters, setDeadLetters] = useState<DeadLetter[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    getDeadLetters(filters)
      .then((page) => {
        setDeadLetters(page.items);
        setNextCursor(page.nextCursor);
      })
      .catch((err: unknown) => setError(getErrorMessage(err)))
      .finally(() => setLoading(false));
  }, [filters]);

  async function loadMore(cursor: string) {
    setLoading(true);
    setError(null);
    try {
      const page = await getDeadLetters(filters, cursor);
      setDeadLetters([...deadLetters, ...page.items]);
      setNextCursor(page.nextCursor);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }

  const hasRows = deadLetters.length > 0;

  return (
    <>
      <DeadLettersStats filters={filters} />

      {hasRows && <DeadLettersTable deadLetters={deadLetters} />}
      {loading && <Spinner />}
      {error && (
        // Closable only when there are rows: otherwise the page would say nothing was found.
        <Toast
          kind="error"
          message={t.deadLetters.couldNotLoad(error)}
          onClose={hasRows ? () => setError(null) : undefined}
        />
      )}
      {!loading && !error && !hasRows && <p>{t.deadLetters.none}</p>}

      {nextCursor && (
        <div className={styles.footer}>
          <Button disabled={loading} onClick={() => void loadMore(nextCursor)}>
            {t.common.loadMore}
          </Button>
        </div>
      )}
    </>
  );
}
