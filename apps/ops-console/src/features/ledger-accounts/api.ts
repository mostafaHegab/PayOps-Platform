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

/** A merchant in the list, with the accounts that match the filters. */
export interface LedgerMerchant {
  merchantId: string;
  /** When the first of those accounts was created. */
  createdAt: string;
  accounts: AccountBalance[];
}

/** The net balance of one type of account in one currency. */
export interface AccountTypeTotal {
  type: AccountType;
  currency: string;
  /** Signed minor units: positive is a debit balance, negative a credit balance. */
  balanceMinor: number;
}

export interface LedgerAccountStats {
  accounts: number;
  merchants: number;
  totals: AccountTypeTotal[];
}

/** Query parameters of the merchant list and its statistics. Axios leaves out the ones that are undefined. */
export interface LedgerAccountFilters {
  merchantId?: string;
  type?: string;
  currency?: string;
  createdFrom?: string;
  createdTo?: string;
}

export interface LedgerMerchantsPageResult {
  items: LedgerMerchant[];
  /** Send it back to get the next page; null on the last one. */
  nextCursor: string | null;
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
  currency?: string;
  createdFrom?: string;
  createdTo?: string;
}

/** Gets one page of merchants with their account balances, by merchant id. */
export async function getLedgerMerchants(
  filters: LedgerAccountFilters,
  cursor?: string,
): Promise<LedgerMerchantsPageResult> {
  const response = await api.get<LedgerMerchantsPageResult>('/ledger/merchants', {
    params: { ...filters, cursor },
  });
  return response.data;
}

/** Counts the accounts matching the filters and sums their balances. */
export async function getLedgerAccountStats(
  filters: LedgerAccountFilters,
): Promise<LedgerAccountStats> {
  const response = await api.get<LedgerAccountStats>('/ledger/accounts/stats', { params: filters });
  return response.data;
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
