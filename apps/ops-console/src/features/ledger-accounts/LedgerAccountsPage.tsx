import type { FormEvent } from 'react';
import { useLocation, useSearchParams } from 'react-router';
import { Button } from '../../components/ui/Button';
import styles from './LedgerAccountsPage.module.css';
import { LedgerResults } from './LedgerResults';

/** The ledger page: a merchant search, and the balances and transactions it finds. */
export function LedgerAccountsPage() {
  // The search is in the URL (?merchantId=...), not in state, so reload, back and shared
  // links keep it.
  const [searchParams, setSearchParams] = useSearchParams();
  const location = useLocation();
  const merchantId = searchParams.get('merchantId') ?? '';

  function show(id: string) {
    // Showing the same merchant again must not add a step to the browser's history.
    setSearchParams(id ? { merchantId: id } : {}, { replace: id === merchantId });
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); // the browser would reload the page
    show(String(new FormData(event.currentTarget).get('merchantId')).trim());
  }

  return (
    <>
      <div className={styles.heading}>
        <div>
          <h1>Ledger accounts</h1>
          <p>Merchant balances and the transactions behind them.</p>
        </div>
        <Button onClick={() => show(merchantId)}>Refresh</Button>
      </div>

      {/* A new key makes a new form, so the box follows the URL when the user goes back. */}
      <form key={merchantId} className={styles.search} onSubmit={handleSubmit}>
        <label>
          Merchant ID
          <input name="merchantId" maxLength={128} defaultValue={merchantId} />
        </label>
        <Button type="submit" variant="primary">
          Search
        </Button>
        {merchantId && <Button onClick={() => show('')}>Clear</Button>}
      </form>

      {/* location.key changes on every navigation, even to the same URL. React then starts the
          results over: empty, loading, and ignoring a late answer to the previous search. */}
      <LedgerResults key={location.key} merchantId={merchantId} />
    </>
  );
}
