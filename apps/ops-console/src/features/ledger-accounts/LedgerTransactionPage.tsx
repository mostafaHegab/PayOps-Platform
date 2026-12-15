import { useEffect, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router';
import { Card, Field } from '../../components/ui/Card';
import cardStyles from '../../components/ui/Card.module.css';
import { OperationBadge } from '../../components/ui/OperationBadge';
import { Spinner } from '../../components/ui/Spinner';
import { Toast } from '../../components/ui/Toast';
import { getErrorMessage } from '../../lib/api';
import { formatDateTime, formatMoney } from '../../lib/format';
import { getLedgerTransaction, type LedgerTransactionDetail } from './api';
import { Postings } from './Postings';

/** The page of one transaction, at /dashboard/ledger-accounts/transactions/:id. */
export function LedgerTransactionPage() {
  // The :id part of the URL. The route always has one; '' only satisfies TypeScript.
  const { id = '' } = useParams();
  // Set by the link in the table; null when the page was opened from its URL.
  const state = useLocation().state as { from?: { path: string; state: unknown } } | null;
  const [transaction, setTransaction] = useState<LedgerTransactionDetail | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    getLedgerTransaction(id)
      .then(setTransaction)
      .catch((err: unknown) => setError(getErrorMessage(err)));
  }, [id]);

  return (
    <>
      <Link
        className={cardStyles.back}
        to={state?.from?.path ?? '/ledger-accounts/transactions'}
        state={state?.from?.state}
      >
        ← Back
      </Link>

      {!transaction && !error && <Spinner />}
      {error && <Toast kind="error" message={error} />}

      {transaction && (
        <>
          <header className={`${cardStyles.card} ${cardStyles.summary}`}>
            <div>
              <OperationBadge operation={transaction.operation} />
              <h1 className={cardStyles.amount}>
                {formatMoney(transaction.amountMinor, transaction.currency)}
              </h1>
              <p>Recorded {formatDateTime(transaction.createdAt)}</p>
            </div>
          </header>

          <div className={cardStyles.grid}>
            <Card icon="ledger" title="What changed" wide>
              <Postings postings={transaction.postings} currency={transaction.currency} />
            </Card>

            <Card icon="card" title="Payment">
              <dl className={cardStyles.fields}>
                <Field label="Merchant" value={transaction.merchantId} />
                <Field label="Provider transaction ID" value={transaction.providerTransactionId} />
                <Field label="Currency" value={transaction.currency} />
              </dl>
            </Card>

            <Card icon="inbox" title="Event">
              <dl className={cardStyles.fields}>
                <Field label="Event ID" value={transaction.eventId} />
                <Field label="Provider" value={transaction.provider} />
                <Field
                  label="Occurred"
                  value={
                    transaction.occurredAt ? formatDateTime(transaction.occurredAt) : 'Not sent'
                  }
                />
              </dl>
            </Card>
          </div>
        </>
      )}
    </>
  );
}
