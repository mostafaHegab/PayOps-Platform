import { Badge } from '../../components/ui/Badge';
import { useI18n } from '../../i18n';
import type { LedgerPosting } from './api';
import styles from './Postings.module.css';

interface PostingsProps {
  postings: LedgerPosting[];
  currency: string;
}

/** What a transaction did to each account, and a check that both sides are equal. */
export function Postings({ postings, currency }: PostingsProps) {
  const { t, formatMoney } = useI18n();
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
    <>
      <ul className={styles.postings}>
        {postings.map(({ id, accountType, amountMinor }) => {
          const debit = amountMinor > 0;
          return (
            <li key={id} className={`${styles.posting} ${debit ? styles.debit : styles.credit}`}>
              <p className={styles.account}>
                {t.ledger.accountNames[accountType]}
                <Badge
                  tone={debit ? 'blue' : 'violet'}
                  text={debit ? t.ledger.debit : t.ledger.credit}
                />
              </p>
              <p className={styles.amount}>{formatMoney(Math.abs(amountMinor), currency)}</p>
              <p>{t.ledger.describePosting(accountType, amountMinor)}</p>
            </li>
          );
        })}
      </ul>
      {debits === credits ? (
        <p className={styles.balanced}>{t.ledger.balanced(formatMoney(debits, currency))}</p>
      ) : (
        // The database refuses such a transaction, so this would be a bug worth seeing.
        <p className={styles.unbalanced}>
          {t.ledger.notBalanced(formatMoney(debits, currency), formatMoney(credits, currency))}
        </p>
      )}
    </>
  );
}
