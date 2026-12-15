import { Link } from 'react-router';
import { formatDateTime, formatMoney } from '../../lib/format';
import type { WebhookEvent } from './api';
import styles from './WebhookEventsTable.module.css';

/** The list of events. Clicking a row opens that event's page. */
export function WebhookEventsTable({ events }: { events: WebhookEvent[] }) {
  return (
    <div className={styles.scroll}>
      <table className={styles.table}>
        <thead>
          <tr>
            <th>Received</th>
            <th>Provider</th>
            <th>Event ID</th>
            <th>Merchant</th>
            <th>Transaction</th>
            <th>Operation</th>
            <th>Status</th>
            <th className={styles.amount}>Amount</th>
            <th>Source</th>
          </tr>
        </thead>
        <tbody>
          {events.map((event) => (
            <tr key={event.id}>
              <td>{formatDateTime(event.receivedAt)}</td>
              <td>{event.provider}</td>
              <td>
                {/* The CSS stretches this link over the whole row. */}
                <Link className={styles.open} to={`/webhook-events/${event.id}`}>
                  {event.eventId}
                </Link>
              </td>
              <td>{event.merchantId}</td>
              <td>{event.transactionId}</td>
              <td>{event.operation}</td>
              <td className={styles[event.status]}>{event.status}</td>
              <td className={styles.amount}>{formatMoney(event.amountMinor, event.currency)}</td>
              <td>{event.source}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
