import styles from '../../components/ui/Table.module.css';
import { formatMoney } from '../../lib/format';
import { accountNames } from './accounts';
import type { LedgerPosting } from './api';

interface PostingsTableProps {
  postings: LedgerPosting[];
  currency: string;
}

/** A transaction's postings in debit and credit columns. The two totals must be equal. */
export function PostingsTable({ postings, currency }: PostingsTableProps) {
  // Whole minor units, so the sums are exact.
  let debits = 0;
  let credits = 0;
  for (const { amountMinor } of postings) {
    if (amountMinor > 0) {
      debits += amountMinor;
    } else {
      credits -= amountMinor; // credits are negative: this adds the positive amount
    }
  }

  return (
    <div className={styles.scroll}>
      <table className={styles.table}>
        <thead>
          <tr>
            <th>Account</th>
            <th className={styles.amount}>Debit</th>
            <th className={styles.amount}>Credit</th>
          </tr>
        </thead>
        <tbody>
          {postings.map(({ id, accountType, amountMinor }) => (
            <tr key={id}>
              <td>{accountNames[accountType]}</td>
              <td className={styles.amount}>
                {amountMinor > 0 && formatMoney(amountMinor, currency)}
              </td>
              <td className={styles.amount}>
                {amountMinor < 0 && formatMoney(-amountMinor, currency)}
              </td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <th scope="row">Total</th>
            <td className={styles.amount}>{formatMoney(debits, currency)}</td>
            <td className={styles.amount}>{formatMoney(credits, currency)}</td>
          </tr>
        </tfoot>
      </table>
    </div>
  );
}
