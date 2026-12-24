import { Badge } from '../../components/ui/Badge';
import { useI18n } from '../../i18n';
import styles from './AccountTotals.module.css';
import type { AccountTypeTotal } from './api';

/**
 * Balances of one account type, one line per currency: amounts in different currencies can't
 * be added up. The sign is shown as debit or credit.
 */
export function AccountTotals({ totals }: { totals: AccountTypeTotal[] }) {
  const { t, formatMoney } = useI18n();
  if (totals.length === 0) {
    return '–';
  }
  return totals.map(({ currency, balanceMinor }) => (
    <div key={currency} className={styles.total}>
      {formatMoney(Math.abs(balanceMinor), currency)}
      {balanceMinor > 0 && <Badge tone="blue" text={t.ledger.debit} />}
      {balanceMinor < 0 && <Badge tone="violet" text={t.ledger.credit} />}
    </div>
  ));
}
