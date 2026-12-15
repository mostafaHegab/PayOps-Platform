import type { FormEvent } from 'react';
import { Button } from '../../components/ui/Button';
import type { WebhookEventFilters } from './api';
import styles from './WebhookEventsFilters.module.css';

const operations = ['purchase', 'authorize', 'capture', 'refund', 'void', 'chargeback'];
const statuses = ['pending', 'succeeded', 'failed'];
const sources = ['provider', 'manual'];

interface WebhookEventsFiltersProps {
  disabled: boolean;
  onSearch: (filters: WebhookEventFilters) => void;
}

/** The filter form. Nothing is sent until Apply (or Enter). */
export function WebhookEventsFilters({ disabled, onSearch }: WebhookEventsFiltersProps) {
  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); // the browser would reload the page
    const form = new FormData(event.currentTarget);
    // An empty input becomes undefined: no filter.
    const value = (name: string) => String(form.get(name)).trim() || undefined;

    onSearch({
      provider: value('provider'),
      merchantId: value('merchantId'),
      transactionId: value('transactionId'),
      operation: value('operation'),
      status: value('status'),
      source: value('source'),
      receivedFrom: startOfDay(value('fromDate')),
      // The API excludes receivedTo itself, so use the start of the next day.
      receivedTo: startOfDay(value('toDate'), 1),
    });
  }

  return (
    <form className={styles.form} onSubmit={handleSubmit} onReset={() => onSearch({})}>
      <label className={styles.field}>
        Provider
        <input name="provider" maxLength={128} />
      </label>
      <label className={styles.field}>
        Merchant ID
        <input name="merchantId" maxLength={128} />
      </label>
      <label className={styles.field}>
        Transaction ID
        <input name="transactionId" maxLength={128} />
      </label>
      <SelectField label="Operation" name="operation" options={operations} />
      <SelectField label="Status" name="status" options={statuses} />
      <SelectField label="Source" name="source" options={sources} />
      <label className={styles.field}>
        Received from
        <input name="fromDate" type="date" />
      </label>
      <label className={styles.field}>
        Received to
        <input name="toDate" type="date" />
      </label>
      <div className={styles.actions}>
        <Button type="submit" variant="primary" disabled={disabled}>
          Apply
        </Button>
        <Button type="reset" disabled={disabled}>
          Clear
        </Button>
      </div>
    </form>
  );
}

interface SelectFieldProps {
  label: string;
  name: string;
  options: string[];
}

function SelectField({ label, name, options }: SelectFieldProps) {
  return (
    <label className={styles.field}>
      {label}
      <select name={name}>
        <option value="">All</option>
        {options.map((option) => (
          <option key={option}>{option}</option>
        ))}
      </select>
    </label>
  );
}

/** Midnight of a YYYY-MM-DD day in the user's time zone, as the ISO time the API expects. */
function startOfDay(day: string | undefined, addDays = 0): string | undefined {
  if (!day) {
    return undefined;
  }
  const date = new Date(`${day}T00:00:00`);
  date.setDate(date.getDate() + addDays);
  return date.toISOString();
}
