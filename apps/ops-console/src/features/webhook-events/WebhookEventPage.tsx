import { useEffect, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router';
import { Button } from '../../components/ui/Button';
import { Card, Field } from '../../components/ui/Card';
import cardStyles from '../../components/ui/Card.module.css';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { OperationBadge } from '../../components/ui/OperationBadge';
import { Spinner } from '../../components/ui/Spinner';
import { Toast } from '../../components/ui/Toast';
import { getErrorMessage } from '../../lib/api';
import { formatDateTime, formatMoney } from '../../lib/format';
import { getWebhookEvent, replayWebhookEvent, type WebhookEventDetail } from './api';
import { StatusBadge } from './StatusBadge';
import styles from './WebhookEventPage.module.css';

/** The page of one event, at /dashboard/webhook-events/:id: all its fields, and replay. */
export function WebhookEventPage() {
  // The :id part of the URL. The route always has one; '' only satisfies TypeScript.
  const { id = '' } = useParams();
  // Set by the link in the table, and by the form that publishes an event (with a message);
  // null when the page was opened from its URL.
  const state = useLocation().state as { search?: string; message?: string } | null;
  const [event, setEvent] = useState<WebhookEventDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(state?.message ?? null);
  const [confirming, setConfirming] = useState(false);
  const [replaying, setReplaying] = useState(false);

  useEffect(() => {
    getWebhookEvent(id)
      .then(setEvent)
      .catch((err: unknown) => setError(getErrorMessage(err)));
  }, [id]);

  async function handleReplay() {
    setReplaying(true);
    setError(null);
    setMessage(null);
    try {
      await replayWebhookEvent(id);
      setMessage('Published again. The ledger processes it separately.');
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setReplaying(false);
    }
  }

  return (
    <>
      <Link className={cardStyles.back} to={`/webhook-events${state?.search ?? ''}`}>
        ← Back to webhook events
      </Link>

      {!event && !error && <Spinner />}

      {event && (
        <>
          <header className={`${cardStyles.card} ${cardStyles.summary} ${styles[event.status]}`}>
            <div>
              <OperationBadge operation={event.operation} />
              <h1 className={cardStyles.amount}>
                {formatMoney(event.amountMinor, event.currency)}
                <StatusBadge status={event.status} />
              </h1>
              <p>Received {formatDateTime(event.receivedAt)}</p>
            </div>
            <Button variant="primary" disabled={replaying} onClick={() => setConfirming(true)}>
              {replaying ? 'Publishing…' : 'Replay event'}
            </Button>
          </header>

          <div className={cardStyles.grid}>
            <Card icon="card" title="Payment">
              <dl className={cardStyles.fields}>
                <Field label="Merchant" value={event.merchantId} />
                <Field label="Merchant order" value={event.merchantOrderId} />
                <Field label="Transaction" value={event.transactionId} />
                <Field label="Currency" value={event.currency} />
              </dl>
            </Card>

            <Card icon="inbox" title="Event">
              <dl className={cardStyles.fields}>
                <Field label="Event ID" value={event.eventId} />
                <Field label="Provider" value={event.provider} />
                <Field label="Source" value={event.source} />
                <Field
                  label="Occurred"
                  value={event.occurredAt ? formatDateTime(event.occurredAt) : 'Not sent'}
                />
              </dl>
            </Card>

            <Card icon="code" title="Metadata" wide>
              {event.metadata ? (
                <pre className={cardStyles.code}>{JSON.stringify(event.metadata, null, 2)}</pre>
              ) : (
                <p>None sent.</p>
              )}
            </Card>
          </div>
        </>
      )}

      {message && <Toast kind="success" message={message} onClose={() => setMessage(null)} />}

      {confirming && (
        <ConfirmDialog
          title="Replay this event?"
          message="It will be published to the ledger again. If the ledger already processed it, nothing is posted twice."
          confirmLabel="Replay"
          onConfirm={() => void handleReplay()}
          onClose={() => setConfirming(false)}
        />
      )}

      {error && (
        // Closable only when the event is shown: otherwise the page would be left empty.
        <Toast kind="error" message={error} onClose={event ? () => setError(null) : undefined} />
      )}
    </>
  );
}
