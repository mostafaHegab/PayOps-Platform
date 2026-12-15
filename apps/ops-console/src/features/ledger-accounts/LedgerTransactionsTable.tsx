import { Link, useLocation } from 'react-router';
import { OperationBadge } from '../../components/ui/OperationBadge';
import styles from '../../components/ui/Table.module.css';
import { formatDateTime, formatMoney } from '../../lib/format';
import type { LedgerTransaction } from './api';

/** The list of transactions. Clicking a row opens that transaction's page. */
export function LedgerTransactionsTable({ transactions }: { transactions: LedgerTransaction[] }) {
  const { search } = useLocation();
  return (
    <div className={styles.scroll}>
      <table className={styles.table}>
        <thead>
          <tr>
            <th>Recorded</th>
            <th>Operation</th>
            <th>Event ID</th>
            <th>Payment</th>
            <th>Merchant</th>
            <th className={styles.amount}>Amount</th>
          </tr>
        </thead>
        <tbody>
          {transactions.map((transaction) => (
            <tr key={transaction.id}>
              <td>{formatDateTime(transaction.createdAt)}</td>
              <td>
                <OperationBadge operation={transaction.operation} />
              </td>
              <td>
                {/* The CSS stretches this link over the whole row. `state` tells the next
                    page which search to go back to. */}
                <Link
                  className={styles.open}
                  to={`/ledger-accounts/transactions/${transaction.id}`}
                  state={{ search }}
                >
                  {transaction.eventId}
                </Link>
              </td>
              <td className={styles.mono}>{transaction.providerTransactionId}</td>
              <td className={styles.mono}>{transaction.merchantId}</td>
              <td className={styles.amount}>
                {formatMoney(transaction.amountMinor, transaction.currency)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
