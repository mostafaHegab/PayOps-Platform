import { api } from '../../lib/api';

export type AccountType = 'provider_clearing' | 'merchant_payable';

export interface AccountBalance {
  accountId: string;
  type: AccountType;
  currency: string;
  /** Signed minor units: positive is a debit balance, negative a credit balance. */
  balanceMinor: number;
  postingCount: number;
}

export interface LedgerTransaction {
  id: string;
  merchantId: string;
  provider: string;
  eventId: string;
  providerTransactionId: string;
  operation: string;
  /** Minor units, always positive. The postings carry the sign. */
  amountMinor: number;
  currency: string;
  occurredAt: string | null;
  createdAt: string;
}

export interface LedgerPosting {
  id: string;
  accountId: string;
  accountType: AccountType;
  /** Signed minor units: positive is a debit, negative a credit. */
  amountMinor: number;
  currency: string;
}

export interface LedgerTransactionDetail extends LedgerTransaction {
  postings: LedgerPosting[];
}

export interface LedgerTransactionsPageResult {
  items: LedgerTransaction[];
  /** Send it back to get the next page; null on the last one. */
  nextCursor: string | null;
}

/** Query parameters of the list. Axios leaves out the ones that are undefined. */
export interface LedgerFilters {
  merchantId?: string;
  operation?: string;
  createdFrom?: string;
  createdTo?: string;
}

/** Gets a merchant's accounts with their balances. Empty for a merchant the ledger doesn't know. */
export async function getMerchantBalances(merchantId: string): Promise<AccountBalance[]> {
  const response = await api.get<{ accounts: AccountBalance[] }>(
    `/ledger/merchants/${encodeURIComponent(merchantId)}/balances`,
  );
  return response.data.accounts;
}

/** Gets one page of transactions, newest first. */
export async function getLedgerTransactions(
  filters: LedgerFilters,
  cursor?: string,
): Promise<LedgerTransactionsPageResult> {
  const response = await api.get<LedgerTransactionsPageResult>('/ledger/transactions', {
    params: { ...filters, cursor },
  });
  return response.data;
}

/** Gets one transaction with its postings. The id comes from the URL, so it's encoded. */
export async function getLedgerTransaction(id: string): Promise<LedgerTransactionDetail> {
  const response = await api.get<LedgerTransactionDetail>(
    `/ledger/transactions/${encodeURIComponent(id)}`,
  );
  return response.data;
}
