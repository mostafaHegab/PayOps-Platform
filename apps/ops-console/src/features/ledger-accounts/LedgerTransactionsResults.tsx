import { useEffect, useState } from 'react';
import { Button } from '../../components/ui/Button';
import { Spinner } from '../../components/ui/Spinner';
import { Toast } from '../../components/ui/Toast';
import { getErrorMessage } from '../../lib/api';
import { getLedgerTransactions, type LedgerFilters, type LedgerTransaction } from './api';
import styles from './ledger.module.css';
import { LedgerTransactionsTable } from './LedgerTransactionsTable';

interface LedgerTransactionsResultsProps {
  initialFilters: LedgerFilters;
  /** False on a merchant's page, where every row has the same merchant. */
  showMerchant: boolean;
}

/**
 * The transactions for one set of filters. The page gives it a new `key` for new filters, so
 * here they never change.
 */
export function LedgerTransactionsResults({
  initialFilters,
  showMerchant,
}: LedgerTransactionsResultsProps) {
  // Kept in state: the page builds a new object on every render, and the effect below would
  // take each one for a change.
  const [filters] = useState(initialFilters);
  const [transactions, setTransactions] = useState<LedgerTransaction[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    getLedgerTransactions(filters)
      .then((page) => {
        setTransactions(page.items);
        setNextCursor(page.nextCursor);
      })
      .catch((err: unknown) => setError(getErrorMessage(err)))
      .finally(() => setLoading(false));
  }, [filters]);

  async function loadMore(cursor: string) {
    setLoading(true);
    setError(null);
    try {
      const page = await getLedgerTransactions(filters, cursor);
      setTransactions([...transactions, ...page.items]);
      setNextCursor(page.nextCursor);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }

  const hasRows = transactions.length > 0;

  return (
    <>
      {hasRows && (
        <LedgerTransactionsTable transactions={transactions} showMerchant={showMerchant} />
      )}
      {loading && <Spinner />}
      {error && (
        // Closable only when there are rows: otherwise the page would say nothing was found.
        <Toast
          kind="error"
          message={`Could not load the transactions: ${error}`}
          onClose={hasRows ? () => setError(null) : undefined}
        />
      )}
      {!loading && !error && !hasRows && <p>No transactions found for these dates and filters.</p>}

      {nextCursor && (
        <div className={styles.footer}>
          <Button disabled={loading} onClick={() => void loadMore(nextCursor)}>
            Load more
          </Button>
        </div>
      )}
    </>
  );
}
