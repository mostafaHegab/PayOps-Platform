import { useEffect, useState } from 'react';
import { Button } from '../../components/ui/Button';
import { Spinner } from '../../components/ui/Spinner';
import { Toast } from '../../components/ui/Toast';
import { getErrorMessage } from '../../lib/api';
import {
  getLedgerTransactions,
  getMerchantBalances,
  type AccountBalance,
  type LedgerTransaction,
} from './api';
import { BalanceCards } from './BalanceCards';
import styles from './LedgerAccountsPage.module.css';
import { LedgerTransactionsTable } from './LedgerTransactionsTable';

/** One merchant's balances and transactions, or everyone's transactions when the id is ''. */
export function LedgerResults({ merchantId }: { merchantId: string }) {
  const [accounts, setAccounts] = useState<AccountBalance[]>([]);
  const [transactions, setTransactions] = useState<LedgerTransaction[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    // Both requests run at the same time; if either fails, the page shows the error.
    Promise.all([
      merchantId ? getMerchantBalances(merchantId) : [],
      getLedgerTransactions(merchantId || undefined),
    ])
      .then(([balances, page]) => {
        setAccounts(balances);
        setTransactions(page.items);
        setNextCursor(page.nextCursor);
      })
      .catch((err: unknown) => setError(getErrorMessage(err)))
      .finally(() => setLoading(false));
  }, [merchantId]);

  async function loadMore(cursor: string) {
    setLoading(true);
    setError(null);
    try {
      const page = await getLedgerTransactions(merchantId || undefined, cursor);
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
      {!merchantId && <p className={styles.hint}>Search for a merchant to see its balances.</p>}
      {accounts.length > 0 && <BalanceCards accounts={accounts} />}

      {hasRows && (
        <>
          <h2>{merchantId ? 'Transactions' : 'Latest transactions, all merchants'}</h2>
          <LedgerTransactionsTable transactions={transactions} />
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
      {!loading && !error && !hasRows && (
        <p>{merchantId ? `No ledger entries for ${merchantId}.` : 'The ledger is empty.'}</p>
      )}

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
