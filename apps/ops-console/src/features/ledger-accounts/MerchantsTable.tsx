import { Link, useLocation } from 'react-router';
import styles from '../../components/ui/Table.module.css';
import { formatDateTime } from '../../lib/format';
import { AccountTotals } from './AccountTotals';
import type { AccountType, LedgerMerchant } from './api';

/**
 * One row per merchant, with a line per currency in each of its two balance columns. Clicking
 * a row opens that merchant's page.
 */
export function MerchantsTable({ merchants }: { merchants: LedgerMerchant[] }) {
  const { search } = useLocation();
  return (
    <div className={styles.scroll}>
      <table className={styles.table}>
        <thead>
          <tr>
            <th>Merchant</th>
            <th>Provider clearing</th>
            <th>Merchant payable</th>
            <th>Created</th>
          </tr>
        </thead>
        <tbody>
          {merchants.map((merchant) => {
            const accountsOf = (type: AccountType) =>
              merchant.accounts.filter((account) => account.type === type);
            return (
              <tr key={merchant.merchantId}>
                <td>
                  {/* The CSS stretches this link over the whole row. `state` tells the next
                      page which filters to go back to. */}
                  <Link
                    className={styles.open}
                    to={`/ledger-accounts/merchants/${encodeURIComponent(merchant.merchantId)}`}
                    state={{ search }}
                  >
                    {merchant.merchantId}
                  </Link>
                </td>
                <td>
                  <AccountTotals totals={accountsOf('provider_clearing')} />
                </td>
                <td>
                  <AccountTotals totals={accountsOf('merchant_payable')} />
                </td>
                <td>{formatDateTime(merchant.createdAt)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
