import { useEffect, useState } from 'react';
import { Button } from '../../components/ui/Button';
import { Spinner } from '../../components/ui/Spinner';
import { Toast } from '../../components/ui/Toast';
import { getErrorMessage } from '../../lib/api';
import {
  getLedgerTransactions,
  getMerchantBalances,
  type AccountBalance,
  type LedgerFilters,
  type LedgerTransaction,
} from './api';
import { BalanceCards } from './BalanceCards';
import styles from './LedgerAccountsPage.module.css';
import { LedgerTransactionsTable } from './LedgerTransactionsTable';

/**
 * The transactions for one set of filters and, with a merchant, its balances. The page gives
 * it a new `key` for new filters, so here they never change.
 */
export function LedgerResults({ initialFilters }: { initialFilters: LedgerFilters }) {
  // Kept in state: the page builds a new object on every render, and the effect below would
  // take each one for a change.
  const [filters] = useState(initialFilters);
  const { merchantId } = filters;
  const [accounts, setAccounts] = useState<AccountBalance[]>([]);
  const [transactions, setTransactions] = useState<LedgerTransaction[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    // Both requests run at the same time; if either fails, the page shows the error.
    Promise.all([merchantId ? getMerchantBalances(merchantId) : [], getLedgerTransactions(filters)])
      .then(([balances, page]) => {
        setAccounts(balances);
        setTransactions(page.items);
        setNextCursor(page.nextCursor);
      })
      .catch((err: unknown) => setError(getErrorMessage(err)))
      .finally(() => setLoading(false));
  }, [filters, merchantId]);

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
      {!merchantId && <p className={styles.hint}>Filter by a merchant ID to see its balances.</p>}
      {accounts.length > 0 && (
        <>
          <h2>Current balances</h2>
          <p className={styles.hint}>All of the merchant's transactions, whatever the filters.</p>
          <BalanceCards accounts={accounts} />
        </>
      )}

      {hasRows && (
        <>
          <h2>{merchantId ? 'Transactions' : 'Transactions, all merchants'}</h2>
          <LedgerTransactionsTable transactions={transactions} showMerchant={!merchantId} />
        </>
      )}
      {loading && <Spinner />}
      {error && (
        // Closable only when there are rows: otherwise the page would say nothing was found.
        <Toast
          kind="error"
          message={`Could not load the ledger: ${error}`}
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
