import { isAxiosError } from 'axios';
import { useState, type ComponentProps, type FormEvent } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import cardStyles from '../../components/ui/Card.module.css';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { Toast } from '../../components/ui/Toast';
import { getErrorMessage } from '../../lib/api';
import { formatMoney } from '../../lib/format';
import { parseMoney } from '../../lib/parseMoney';
import { createWebhookEvent, type NewWebhookEvent } from './api';
import { webhookOperations, webhookStatuses } from './options';
import styles from './PublishEventPage.module.css';

/**
 * The form to publish an event by hand, at /dashboard/webhook-events/new: one that the
 * provider shows but never delivered.
 */
export function PublishEventPage() {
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
      setError('The amount must be a number such as 150 or 150.50.');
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
      const message = published
        ? 'Stored and published to the ledger.'
        : 'Stored, but not published: this event moves no money.';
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
        ← Back to webhook events
      </Link>
      <h1>Publish Event</h1>
      <p>For an event that the provider shows but never sent. Copy its values from there.</p>

      <form className={styles.form} onSubmit={handleSubmit}>
        <Card icon="inbox" title="Event">
          <div className={styles.fields}>
            <Field
              label="Provider"
              name="provider"
              placeholder="mockpay"
              pattern="[A-Za-z0-9_\-]+"
              title="Letters, digits, _ and - only"
            />
            <Field
              label="Event ID"
              name="eventId"
              placeholder="evt_01JF3Z8Q2M7X"
              hint="The provider's own ID. With another one, a late delivery would count twice."
            />
            <Field label="Merchant ID" name="merchantId" placeholder="mrc_1001" />
            <Field label="Merchant order ID" name="merchantOrderId" placeholder="ORD-2026-000123" />
            <Field label="Transaction ID" name="transactionId" placeholder="txn_8842100391" />
            <Field
              label="Amount (USD)"
              name="amount"
              placeholder="150.00"
              inputMode="decimal"
              pattern="\s*\d+(\.\d{1,2})?\s*"
              title="A number such as 150 or 150.50"
            />
            <Choice label="Operation" name="operation" options={webhookOperations} />
            <Choice label="Status" name="status" options={webhookStatuses} />
            <Field
              label="Occurred (optional)"
              name="occurredAt"
              type="datetime-local"
              required={false}
              hint="In your time zone."
            />
          </div>
          <div className={styles.actions}>
            {storedId && (
              <Link to={`/webhook-events/${storedId}`} state={{ search: state?.search }}>
                Open the stored event
              </Link>
            )}
            <Button type="submit" variant="primary" disabled={publishing}>
              {publishing ? 'Publishing…' : 'Publish event'}
            </Button>
          </div>
        </Card>
      </form>

      {confirming && (
        <ConfirmDialog
          title="Publish this event?"
          message={`A ${confirming.status} ${confirming.operation} of ${formatMoney(confirming.amountMinor, confirming.currency)} for ${confirming.merchantId}. If it moves money, the ledger records it, and that can't be undone.`}
          confirmLabel="Publish"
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
      {/* The pattern: at least one character that isn't a space. */}
      <input className={styles.control} required maxLength={128} pattern=".*\S.*" {...input} />
      {hint && <span className={styles.hint}>{hint}</span>}
    </label>
  );
}

/** A list without a chosen value: the person has to pick one, not overlook a default. */
function Choice({ label, name, options }: { label: string; name: string; options: string[] }) {
  return (
    <label className={styles.field}>
      {label}
      <select className={styles.control} name={name} required defaultValue="">
        <option value="" disabled>
          Choose…
        </option>
        {options.map((option) => (
          <option key={option}>{option}</option>
        ))}
      </select>
    </label>
  );
}
