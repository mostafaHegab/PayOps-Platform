import { Link, useLocation, type Location } from 'react-router';
import { OperationBadge } from '../../components/ui/OperationBadge';
import styles from '../../components/ui/Table.module.css';
import { useI18n } from '../../i18n';
import type { LedgerTransaction } from './api';

interface LedgerTransactionsTableProps {
  transactions: LedgerTransaction[];
  /** false for one merchant's transactions: the column would repeat the same value. */
  showMerchant: boolean;
}

/** The list of transactions. Clicking a row opens that transaction's page. */
export function LedgerTransactionsTable({
  transactions,
  showMerchant,
}: LedgerTransactionsTableProps) {
  const { t, formatDateTime, formatMoney } = useI18n();
  // Tells the transaction's page where to go back to: this list is on two pages. The page's
  // own state goes along, so that its back link still works after coming back.
  const { pathname, search, state } = useLocation() as Location<unknown>;
  const from = { path: pathname + search, state };
  return (
    <div className={styles.scroll}>
      <table className={styles.table}>
        <thead>
          <tr>
            <th>{t.fields.recorded}</th>
            <th>{t.fields.operation}</th>
            <th>{t.fields.eventId}</th>
            <th>{t.fields.providerTransactionId}</th>
            {showMerchant && <th>{t.fields.merchant}</th>}
            <th className={styles.amount}>{t.fields.amount}</th>
          </tr>
        </thead>
        <tbody>
          {transactions.map((transaction) => (
            <tr key={transaction.id}>
              <td>{formatDateTime(transaction.createdAt)}</td>
              <td>
                <OperationBadge operation={transaction.operation} />
              </td>
              <td className={styles.cut}>
                {/* The CSS stretches this link over the whole row. */}
                <Link
                  className={styles.open}
                  to={`/ledger-accounts/transactions/${transaction.id}`}
                  state={{ from }}
                >
                  {transaction.eventId}
                </Link>
              </td>
              <td className={`${styles.mono} ${styles.cut}`}>
                {transaction.providerTransactionId}
              </td>
              {showMerchant && (
                <td className={`${styles.mono} ${styles.cut}`}>{transaction.merchantId}</td>
              )}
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
