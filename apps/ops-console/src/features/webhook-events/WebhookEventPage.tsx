import { useEffect, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router';
import { Button } from '../../components/ui/Button';
import { Card, Field } from '../../components/ui/Card';
import cardStyles from '../../components/ui/Card.module.css';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { OperationBadge } from '../../components/ui/OperationBadge';
import { Spinner } from '../../components/ui/Spinner';
import { Toast } from '../../components/ui/Toast';
import { useI18n } from '../../i18n';
import { getErrorMessage } from '../../lib/api';
import { getWebhookEvent, replayWebhookEvent, type WebhookEventDetail } from './api';
import { StatusBadge } from './StatusBadge';
import styles from './WebhookEventPage.module.css';

/** The page of one event, at /dashboard/webhook-events/:id: all its fields, and replay. */
export function WebhookEventPage() {
  const { t, formatDateTime, formatMoney } = useI18n();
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
      setMessage(t.webhooks.publishedAgain);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setReplaying(false);
    }
  }

  return (
    <>
      <Link className={cardStyles.back} to={`/webhook-events${state?.search ?? ''}`}>
        {t.webhooks.back}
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
              <p>{t.webhooks.receivedAt(formatDateTime(event.receivedAt))}</p>
            </div>
            <Button variant="primary" disabled={replaying} onClick={() => setConfirming(true)}>
              {replaying ? t.webhooks.publishing : t.webhooks.replay}
            </Button>
          </header>

          <div className={cardStyles.grid}>
            <Card icon="card" title={t.webhooks.payment}>
              <dl className={cardStyles.fields}>
                <Field label={t.fields.merchant} value={event.merchantId} />
                <Field label={t.fields.merchantOrder} value={event.merchantOrderId} />
                <Field label={t.fields.transaction} value={event.transactionId} />
                <Field label={t.fields.currency} value={event.currency} />
              </dl>
            </Card>

            <Card icon="inbox" title={t.webhooks.event}>
              <dl className={cardStyles.fields}>
                <Field label={t.fields.eventId} value={event.eventId} />
                <Field label={t.fields.provider} value={event.provider} />
                <Field label={t.fields.source} value={t.sources[event.source] ?? event.source} />
                <Field
                  label={t.fields.occurred}
                  value={event.occurredAt ? formatDateTime(event.occurredAt) : t.common.notSent}
                />
              </dl>
            </Card>

            <Card icon="code" title={t.webhooks.metadata} wide>
              {event.metadata ? (
                <pre className={cardStyles.code}>{JSON.stringify(event.metadata, null, 2)}</pre>
              ) : (
                <p>{t.webhooks.noMetadata}</p>
              )}
            </Card>
          </div>
        </>
      )}

      {message && <Toast kind="success" message={message} onClose={() => setMessage(null)} />}

      {confirming && (
        <ConfirmDialog
          title={t.webhooks.replayTitle}
          message={t.webhooks.replayMessage}
          confirmLabel={t.webhooks.replayConfirm}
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
