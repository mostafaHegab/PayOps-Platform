import { Link, useLocation } from 'react-router';
import tableStyles from '../../components/ui/Table.module.css';
import { useI18n } from '../../i18n';
import type { DeadLetter } from './api';
import { DeadLetterStatusBadge } from './DeadLetterStatusBadge';

/** The list of dead letters. Clicking a row opens that message's page. */
export function DeadLettersTable({ deadLetters }: { deadLetters: DeadLetter[] }) {
  const { t, formatDateTime } = useI18n();
  const { search } = useLocation();
  return (
    <div className={tableStyles.scroll}>
      <table className={tableStyles.table}>
        <thead>
          <tr>
            <th>{t.deadLetters.failed}</th>
            <th>{t.fields.status}</th>
            <th>{t.fields.messageId}</th>
            <th>{t.fields.reason}</th>
            <th>{t.fields.attempts}</th>
            <th>{t.fields.lastError}</th>
          </tr>
        </thead>
        <tbody>
          {deadLetters.map((letter) => (
            <tr key={letter.id}>
              <td>{formatDateTime(letter.deadLetteredAt)}</td>
              <td>
                <DeadLetterStatusBadge status={letter.status} />
              </td>
              <td className={tableStyles.cut}>
                {/* The CSS stretches this link over the whole row. `state` tells the next
                    page which filters to go back to. */}
                <Link
                  className={tableStyles.open}
                  to={`/ledger-accounts/dead-letter/${letter.id}`}
                  state={{ search }}
                >
                  {letter.messageId ?? t.deadLetters.noMessageId}
                </Link>
              </td>
              <td>{letter.reason}</td>
              <td>{letter.attempts ?? '–'}</td>
              <td className={tableStyles.cut}>{letter.lastError ?? '–'}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
