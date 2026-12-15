import { Link } from 'react-router';
import { OperationBadge } from '../../components/ui/OperationBadge';
import styles from '../../components/ui/Table.module.css';
import { formatDateTime, formatMoney } from '../../lib/format';
import type { WebhookEvent } from './api';
import { StatusBadge } from './StatusBadge';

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
              <td className={styles.mono}>{event.merchantId}</td>
              <td className={styles.mono}>{event.transactionId}</td>
              <td>
                <OperationBadge operation={event.operation} />
              </td>
              <td>
                <StatusBadge status={event.status} />
              </td>
              <td className={styles.amount}>{formatMoney(event.amountMinor, event.currency)}</td>
              <td>{event.source}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
