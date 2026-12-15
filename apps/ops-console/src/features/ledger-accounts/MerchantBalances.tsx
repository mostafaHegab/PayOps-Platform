import { useEffect, useState } from 'react';
import { getErrorMessage } from '../../lib/api';
import { getMerchantBalances, type AccountBalance } from './api';
import { BalanceCards } from './BalanceCards';
import styles from './ledger.module.css';

/**
 * One merchant's current balances. It has its own request, so the transactions still show
 * when this one fails.
 */
export function MerchantBalances({ merchantId }: { merchantId: string }) {
  const [accounts, setAccounts] = useState<AccountBalance[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    getMerchantBalances(merchantId)
      .then(setAccounts)
      .catch((err: unknown) => setError(getErrorMessage(err)));
  }, [merchantId]);

  if (error) return <p className={styles.error}>Could not load the balances: {error}</p>;
  if (accounts.length === 0) return null; // still loading, or the merchant has no accounts

  return (
    <>
      <h2>Current balances</h2>
      <p className={styles.hint}>All of the merchant's transactions, whatever the filters.</p>
      <BalanceCards accounts={accounts} />
    </>
  );
}
