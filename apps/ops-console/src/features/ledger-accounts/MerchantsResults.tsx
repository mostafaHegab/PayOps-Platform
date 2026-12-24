import { useEffect, useState } from 'react';
import { Button } from '../../components/ui/Button';
import { Spinner } from '../../components/ui/Spinner';
import { Toast } from '../../components/ui/Toast';
import { useI18n } from '../../i18n';
import { getErrorMessage } from '../../lib/api';
import { getLedgerMerchants, type LedgerMerchant, type LedgerAccountFilters } from './api';
import styles from './ledger.module.css';
import { MerchantsStats } from './MerchantsStats';
import { MerchantsTable } from './MerchantsTable';

/**
 * The statistics and the merchants for one set of filters. The page gives it a new `key` for new filters, so here
 * they never change.
 */
export function MerchantsResults({ initialFilters }: { initialFilters: LedgerAccountFilters }) {
  const { t } = useI18n();
  // Kept in state: the page builds a new object on every render, and the effect below would
  // take each one for a change.
  const [filters] = useState(initialFilters);
  const [merchants, setMerchants] = useState<LedgerMerchant[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    getLedgerMerchants(filters)
      .then((page) => {
        setMerchants(page.items);
        setNextCursor(page.nextCursor);
      })
      .catch((err: unknown) => setError(getErrorMessage(err)))
      .finally(() => setLoading(false));
  }, [filters]);

  async function loadMore(cursor: string) {
    setLoading(true);
    setError(null);
    try {
      const page = await getLedgerMerchants(filters, cursor);
      setMerchants([...merchants, ...page.items]);
      setNextCursor(page.nextCursor);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }

  const hasRows = merchants.length > 0;

  return (
    <>
      <MerchantsStats filters={filters} />

      {hasRows && <MerchantsTable merchants={merchants} />}
      {loading && <Spinner />}
      {error && (
        // Closable only when there are rows: otherwise the page would say "No merchants found".
        <Toast
          kind="error"
          message={t.ledger.couldNotLoadMerchants(error)}
          onClose={hasRows ? () => setError(null) : undefined}
        />
      )}
      {!loading && !error && !hasRows && <p>{t.ledger.noMerchants}</p>}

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
