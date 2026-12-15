import { Link, useLocation } from 'react-router';
import tableStyles from '../../components/ui/Table.module.css';
import { formatDateTime } from '../../lib/format';
import type { DeadLetter } from './api';
import styles from './deadLetters.module.css';
import { DeadLetterStatusBadge } from './DeadLetterStatusBadge';

/** The list of dead letters. Clicking a row opens that message's page. */
export function DeadLettersTable({ deadLetters }: { deadLetters: DeadLetter[] }) {
  const { search } = useLocation();
  return (
    <div className={tableStyles.scroll}>
      <table className={tableStyles.table}>
        <thead>
          <tr>
            <th>Failed</th>
            <th>Status</th>
            <th>Message ID</th>
            <th>Reason</th>
            <th>Attempts</th>
            <th>Last error</th>
          </tr>
        </thead>
        <tbody>
          {deadLetters.map((letter) => (
            <tr key={letter.id}>
              <td>{formatDateTime(letter.deadLetteredAt)}</td>
              <td>
                <DeadLetterStatusBadge status={letter.status} />
              </td>
              <td>
                {/* The CSS stretches this link over the whole row. `state` tells the next
                    page which filters to go back to. */}
                <Link
                  className={tableStyles.open}
                  to={`/ledger-accounts/dead-letter/${letter.id}`}
                  state={{ search }}
                >
                  {letter.messageId ?? 'No message ID'}
                </Link>
              </td>
              <td>{letter.reason}</td>
              <td>{letter.attempts ?? '–'}</td>
              <td className={styles.error}>{letter.lastError ?? '–'}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
