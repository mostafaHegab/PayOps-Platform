import { isAxiosError } from 'axios';
import { useState, type ComponentProps, type FormEvent } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import cardStyles from '../../components/ui/Card.module.css';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { Toast } from '../../components/ui/Toast';
import { useI18n } from '../../i18n';
import { getErrorMessage } from '../../lib/api';
import { parseMoney } from '../../lib/parseMoney';
import { createWebhookEvent, type NewWebhookEvent } from './api';
import { webhookOperations, webhookStatuses } from './options';
import styles from './PublishEventPage.module.css';

/**
 * The form to publish an event by hand, at /dashboard/webhook-events/new: one that the
 * provider shows but never delivered.
 */
export function PublishEventPage() {
  const { t, formatMoney } = useI18n();
  // Set by the button on the list; null when the page was opened from its URL.
  const state = useLocation().state as { search?: string } | null;
  const navigate = useNavigate();
  // The event to confirm: set by submitting the form, so the dialog is open while it's set.
  const [confirming, setConfirming] = useState<NewWebhookEvent | null>(null);
  const [publishing, setPublishing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // The event that already has this provider and event ID.
  const [storedId, setStoredId] = useState<string | null>(null);

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); // the browser would reload the page
    setError(null);
    setStoredId(null);
    const form = new FormData(event.currentTarget);
    const text = (name: string) => String(form.get(name)).trim();

    const amountMinor = parseMoney(text('amount'));
    if (amountMinor === null) {
      setError(t.webhooks.amountInvalid);
      return;
    }
    const occurredAt = text('occurredAt');
    setConfirming({
      provider: text('provider'),
      eventId: text('eventId'),
      merchantId: text('merchantId'),
      merchantOrderId: text('merchantOrderId'),
      transactionId: text('transactionId'),
      operation: text('operation'),
      status: text('status'),
      amountMinor,
      currency: 'USD',
      // The input has the local time, without a zone. undefined: left out of the request.
      occurredAt: occurredAt ? new Date(occurredAt).toISOString() : undefined,
    });
  }

  async function handlePublish(newEvent: NewWebhookEvent) {
    setPublishing(true);
    try {
      const { id, published } = await createWebhookEvent(newEvent);
      const message = published ? t.webhooks.storedAndPublished : t.webhooks.storedOnly;
      // replace: Back goes to the list, not to the form.
      await navigate(`/webhook-events/${id}`, {
        replace: true,
        state: { search: state?.search, message },
      });
    } catch (err) {
      setError(getErrorMessage(err));
      if (isAxiosError<{ id?: string }>(err) && err.response?.status === 409) {
        setStoredId(err.response.data.id ?? null);
      }
      setPublishing(false);
    }
  }

  return (
    <>
      <Link className={cardStyles.back} to={`/webhook-events${state?.search ?? ''}`}>
        {t.webhooks.back}
      </Link>
      <h1>{t.webhooks.publishEvent}</h1>
      <p>{t.webhooks.publishDescription}</p>

      <form className={styles.form} onSubmit={handleSubmit}>
        <Card icon="inbox" title={t.webhooks.event}>
          <div className={styles.fields}>
            <Field
              label={t.fields.provider}
              name="provider"
              placeholder="mockpay"
              pattern="[A-Za-z0-9_\-]+"
              title={t.webhooks.providerFormat}
            />
            <Field
              label={t.fields.eventId}
              name="eventId"
              placeholder="evt_01JF3Z8Q2M7X"
              hint={t.webhooks.eventIdHint}
            />
            <Field label={t.fields.merchantId} name="merchantId" placeholder="mrc_1001" />
            <Field
              label={t.fields.merchantOrderId}
              name="merchantOrderId"
              placeholder="ORD-2026-000123"
            />
            <Field
              label={t.fields.transactionId}
              name="transactionId"
              placeholder="txn_8842100391"
            />
            <Field
              label={t.webhooks.amountUsd}
              name="amount"
              placeholder="150.00"
              inputMode="decimal"
              pattern="\s*\d+(\.\d{1,2})?\s*"
              title={t.webhooks.amountFormat}
            />
            <Choice
              label={t.fields.operation}
              name="operation"
              options={webhookOperations}
              labels={t.operations}
            />
            <Choice
              label={t.fields.status}
              name="status"
              options={webhookStatuses}
              labels={t.statuses}
            />
            <Field
              label={t.webhooks.occurredOptional}
              name="occurredAt"
              type="datetime-local"
              required={false}
              hint={t.webhooks.occurredHint}
            />
          </div>
          <div className={styles.actions}>
            {storedId && (
              <Link to={`/webhook-events/${storedId}`} state={{ search: state?.search }}>
                {t.webhooks.openStored}
              </Link>
            )}
            <Button type="submit" variant="primary" disabled={publishing}>
              {publishing ? t.webhooks.publishing : t.webhooks.publish}
            </Button>
          </div>
        </Card>
      </form>

      {confirming && (
        <ConfirmDialog
          title={t.webhooks.publishTitle}
          message={t.webhooks.publishMessage({
            status: t.statuses[confirming.status],
            operation: t.operations[confirming.operation],
            amount: formatMoney(confirming.amountMinor, confirming.currency),
            merchantId: confirming.merchantId,
          })}
          confirmLabel={t.webhooks.publishConfirm}
          onConfirm={() => void handlePublish(confirming)}
          onClose={() => setConfirming(null)}
        />
      )}

      {error && <Toast kind="error" message={error} onClose={() => setError(null)} />}
    </>
  );
}

interface FieldProps extends ComponentProps<'input'> {
  label: string;
  hint?: string;
}

/** A text input; required unless told otherwise. The limits are the API's. */
function Field({ label, hint, ...input }: FieldProps) {
  return (
    <label className={styles.field}>
      {label}
      {/* The pattern: at least one character that isn't a space. dir="auto": an ID is written
          from left to right, also on an Arabic page. */}
      <input
        className={styles.control}
        dir="auto"
        required
        maxLength={128}
        pattern=".*\S.*"
        {...input}
      />
      {hint && <span className={styles.hint}>{hint}</span>}
    </label>
  );
}

interface ChoiceProps {
  label: string;
  name: string;
  options: string[];
  /** What to show for each option. */
  labels: Record<string, string>;
}

/** A list without a chosen value: the person has to pick one, not overlook a default. */
function Choice({ label, name, options, labels }: ChoiceProps) {
  const { t } = useI18n();
  return (
    <label className={styles.field}>
      {label}
      <select className={styles.control} name={name} required defaultValue="">
        <option value="" disabled>
          {t.webhooks.choose}
        </option>
        {options.map((option) => (
          <option key={option} value={option}>
            {labels[option]}
          </option>
        ))}
      </select>
    </label>
  );
}
