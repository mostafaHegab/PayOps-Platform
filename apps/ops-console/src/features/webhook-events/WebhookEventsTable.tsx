import { Link, useLocation } from 'react-router';
import { OperationBadge } from '../../components/ui/OperationBadge';
import styles from '../../components/ui/Table.module.css';
import { useI18n } from '../../i18n';
import type { WebhookEvent } from './api';
import { StatusBadge } from './StatusBadge';

/** The list of events. Clicking a row opens that event's page. */
export function WebhookEventsTable({ events }: { events: WebhookEvent[] }) {
  const { t, formatDateTime, formatMoney } = useI18n();
  const { search } = useLocation();
  return (
    <div className={styles.scroll}>
      <table className={styles.table}>
        <thead>
          <tr>
            <th>{t.fields.received}</th>
            <th>{t.fields.provider}</th>
            <th>{t.fields.eventId}</th>
            <th>{t.fields.merchant}</th>
            <th>{t.fields.transaction}</th>
            <th>{t.fields.operation}</th>
            <th>{t.fields.status}</th>
            <th className={styles.amount}>{t.fields.amount}</th>
            <th>{t.fields.source}</th>
          </tr>
        </thead>
        <tbody>
          {events.map((event) => (
            <tr key={event.id}>
              <td>{formatDateTime(event.receivedAt)}</td>
              <td>{event.provider}</td>
              <td>
                {/* The CSS stretches this link over the whole row. `state` tells the next
                    page which filters to go back to. */}
                <Link className={styles.open} to={`/webhook-events/${event.id}`} state={{ search }}>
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
              <td>{t.sources[event.source] ?? event.source}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
