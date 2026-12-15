import { Badge } from '../../components/ui/Badge';
import { formatMoney } from '../../lib/format';
import { accountNames, describeBalance } from './accounts';
import type { AccountBalance } from './api';
import styles from './BalanceCards.module.css';

/** One card per account. The sign is shown as debit or credit, and in words. */
export function BalanceCards({ accounts }: { accounts: AccountBalance[] }) {
  return (
    <ul className={styles.cards}>
      {accounts.map(({ accountId, type, currency, balanceMinor, postingCount }) => (
        <li key={accountId} className={styles.card}>
          <p className={styles.name}>
            {accountNames[type]} · {currency}
          </p>
          <p className={styles.balance}>
            {formatMoney(Math.abs(balanceMinor), currency)}
            {balanceMinor > 0 && <Badge tone="blue" text="debit" />}
            {balanceMinor < 0 && <Badge tone="violet" text="credit" />}
          </p>
          <p>
            {describeBalance(type, balanceMinor)} · {postingCount}{' '}
            {postingCount === 1 ? 'posting' : 'postings'}
          </p>
        </li>
      ))}
    </ul>
  );
}
