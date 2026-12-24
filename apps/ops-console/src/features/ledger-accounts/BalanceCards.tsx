import { Badge } from '../../components/ui/Badge';
import { useI18n } from '../../i18n';
import type { AccountBalance } from './api';
import styles from './BalanceCards.module.css';

/** One card per account. The sign is shown as debit or credit, and in words. */
export function BalanceCards({ accounts }: { accounts: AccountBalance[] }) {
  const { t, formatMoney } = useI18n();
  return (
    <ul className={styles.cards}>
      {accounts.map(({ accountId, type, currency, balanceMinor, postingCount }) => (
        <li key={accountId} className={styles.card}>
          <p className={styles.name}>
            {t.ledger.accountNames[type]} · {currency}
          </p>
          <p className={styles.balance}>
            {formatMoney(Math.abs(balanceMinor), currency)}
            {balanceMinor > 0 && <Badge tone="blue" text={t.ledger.debit} />}
            {balanceMinor < 0 && <Badge tone="violet" text={t.ledger.credit} />}
          </p>
          <p>
            {t.ledger.describeBalance(type, balanceMinor)} · {t.ledger.postings(postingCount)}
          </p>
        </li>
      ))}
    </ul>
  );
}
