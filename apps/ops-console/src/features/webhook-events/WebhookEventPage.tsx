import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router';
import { Button } from '../../components/ui/Button';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { Icon, type IconName } from '../../components/ui/Icon';
import { Spinner } from '../../components/ui/Spinner';
import { Toast } from '../../components/ui/Toast';
import { getErrorMessage } from '../../lib/api';
import { formatDateTime, formatMoney } from '../../lib/format';
import { getWebhookEvent, replayWebhookEvent, type WebhookEventDetail } from './api';
import { OperationBadge, StatusBadge } from './badges';
import styles from './WebhookEventPage.module.css';

/** The page of one event, at /dashboard/webhook-events/:id: all its fields, and replay. */
export function WebhookEventPage() {
  // The :id part of the URL. The route always has one; '' only satisfies TypeScript.
  const { id = '' } = useParams();
  const [event, setEvent] = useState<WebhookEventDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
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
      <Link className={styles.back} to="/webhook-events">
        ← Back to webhook events
      </Link>

      {!event && !error && <Spinner />}

      {event && (
        <>
          <header className={`${styles.card} ${styles.summary} ${styles[event.status]}`}>
            <div>
              <OperationBadge operation={event.operation} />
              <h1 className={styles.amount}>
                {formatMoney(event.amountMinor, event.currency)}
                <StatusBadge status={event.status} />
              </h1>
              <p>Received {formatDateTime(event.receivedAt)}</p>
            </div>
            <Button variant="primary" disabled={replaying} onClick={() => setConfirming(true)}>
              {replaying ? 'Publishing…' : 'Replay event'}
            </Button>
          </header>

          <div className={styles.grid}>
            <section className={styles.card}>
              <CardTitle icon="card" text="Payment" />
              <dl className={styles.fields}>
                <Field label="Merchant" value={event.merchantId} />
                <Field label="Merchant order" value={event.merchantOrderId} />
                <Field label="Transaction" value={event.transactionId} />
                <Field label="Currency" value={event.currency} />
              </dl>
            </section>

            <section className={styles.card}>
              <CardTitle icon="inbox" text="Event" />
              <dl className={styles.fields}>
                <Field label="Event ID" value={event.eventId} />
                <Field label="Provider" value={event.provider} />
                <Field label="Source" value={event.source} />
                <Field
                  label="Occurred"
                  value={event.occurredAt ? formatDateTime(event.occurredAt) : 'Not sent'}
                />
              </dl>
            </section>

            <section className={`${styles.card} ${styles.wide}`}>
              <CardTitle icon="code" text="Metadata" />
              {event.metadata ? (
                <pre className={styles.metadata}>{JSON.stringify(event.metadata, null, 2)}</pre>
              ) : (
                <p>None sent.</p>
              )}
            </section>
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

/** A card's heading, with its icon. */
function CardTitle({ icon, text }: { icon: IconName; text: string }) {
  return (
    <h2 className={styles.cardTitle}>
      <span className={styles.cardIcon}>
        <Icon name={icon} size={18} />
      </span>
      {text}
    </h2>
  );
}

/** One label and its value in a card. */
function Field({ label, value }: { label: string; value: string }) {
  return (
    <div className={styles.field}>
      <dt>{label}</dt>
      <dd>{value}</dd>
    </div>
  );
}
