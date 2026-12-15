import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import {
  InjectRepository,
  type MoneyMovingOperation,
  decodeCursor,
  encodeCursor,
} from '@payops/common';
import type { Repository, SelectQueryBuilder } from 'typeorm';
import {
  type AccountBalanceDto,
  type DailyLedgerTransactionsDto,
  type DailyLedgerTransactionsQueryDto,
  DEFAULT_PAGE_SIZE,
  type LedgerAccountFiltersDto,
  type LedgerAccountStatsDto,
  type LedgerMerchantDto,
  type LedgerPostingDto,
  type LedgerTransactionDetailDto,
  type LedgerTransactionFiltersDto,
  type LedgerTransactionStatsDto,
  type LedgerTransactionSummaryDto,
  type ListLedgerMerchantsQueryDto,
  type ListLedgerMerchantsResponseDto,
  type ListLedgerTransactionsQueryDto,
  type ListLedgerTransactionsResponseDto,
  type MerchantBalancesDto,
} from './dto';
import { LedgerAccountEntity, LedgerPostingEntity, LedgerTransactionEntity } from './entities';
import type { LedgerAccountType } from './enums';

/** Raw row of the balances query (column aliases). SUM/COUNT come back as strings. */
interface BalanceRow {
  account_id: string;
  type: LedgerAccountType;
  currency: string;
  balance_minor: string;
  posting_count: string;
}

/**
 * Read side of the ledger, for operations staff. Never writes, so it can later move to a
 * read replica; separate from LedgerService, which records events.
 */
@Injectable()
export class LedgerQueriesService {
  /**
   * @param transactions Repository for ledger_transactions.
   * @param postings Repository for ledger_postings.
   * @param accounts Repository for ledger_accounts.
   */
  constructor(
    @InjectRepository(LedgerTransactionEntity)
    private readonly transactions: Repository<LedgerTransactionEntity>,
    @InjectRepository(LedgerPostingEntity)
    private readonly postings: Repository<LedgerPostingEntity>,
    @InjectRepository(LedgerAccountEntity)
    private readonly accounts: Repository<LedgerAccountEntity>,
  ) {}

  /**
   * Lists ledger transactions newest first, with keyset (cursor) pagination over
   * (created_at DESC, id DESC), served by idx_ledger_transactions_created_at_id. The cursor
   * holds only the last row's id; its created_at is looked up in SQL so microseconds aren't
   * lost in a JS Date. One extra row is fetched to tell whether another page exists.
   *
   * @param query Validated filters, page size and cursor.
   * @returns The page and the cursor for the next one (null on the last page).
   * @throws BadRequestException when the cursor is malformed or points at no transaction.
   */
  async list(query: ListLedgerTransactionsQueryDto): Promise<ListLedgerTransactionsResponseDto> {
    const limit = query.limit ?? DEFAULT_PAGE_SIZE;
    const cursorId = query.cursor === undefined ? undefined : decodeCursor(query.cursor);

    const qb = this.transactions
      .createQueryBuilder('t')
      .orderBy('t.createdAt', 'DESC')
      .addOrderBy('t.id', 'DESC')
      .limit(limit + 1);

    applyTransactionFilters(qb, query);
    if (cursorId !== undefined) {
      qb.andWhere(
        '(t.createdAt, t.id) < (SELECT c.created_at, c.id FROM ledger_transactions c WHERE c.id = :cursorId)',
        { cursorId },
      );
    }

    const rows = await qb.getMany();

    // An unknown cursor makes the subquery return nothing and the page empty, which would
    // look like "no more transactions". Tell the client instead.
    if (rows.length === 0 && cursorId !== undefined) {
      if (!(await this.transactions.existsBy({ id: cursorId }))) {
        throw new BadRequestException('Invalid cursor');
      }
    }

    const hasMore = rows.length > limit;
    const page = hasMore ? rows.slice(0, limit) : rows;
    const last = page.at(-1);
    return {
      items: page.map((row) => this.toSummary(row)),
      nextCursor: hasMore && last ? encodeCursor(last.id) : null,
    };
  }

  /**
   * Counts the transactions matching the filters and sums their amounts per operation and
   * currency. It reads every matching transaction, so without a date range its cost grows with
   * the ledger; the console requests it apart from the list for that reason.
   *
   * @param filters Validated filters, the same as the list's.
   * @returns The count, and one total per operation and currency.
   * @throws Error when a total exceeds Number.MAX_SAFE_INTEGER (it would lose precision).
   */
  async transactionStats(filters: LedgerTransactionFiltersDto): Promise<LedgerTransactionStatsDto> {
    const qb = this.transactions
      .createQueryBuilder('t')
      .select('t.operation', 'operation')
      .addSelect('t.currency', 'currency')
      .addSelect('COUNT(*)', 'transactions')
      .addSelect('SUM(t.amountMinor)', 'amount')
      .groupBy('t.operation')
      .addGroupBy('t.currency')
      .orderBy('t.currency')
      .addOrderBy('t.operation');
    applyTransactionFilters(qb, filters);
    const rows = await qb.getRawMany<{
      operation: MoneyMovingOperation;
      currency: string;
      transactions: string; // pg returns COUNT and SUM as strings
      amount: string;
    }>();

    const totals = rows.map((row) => ({
      operation: row.operation,
      currency: row.currency,
      transactions: toSafeInteger(row.transactions),
      amountMinor: toSafeInteger(row.amount),
    }));
    // Every transaction is in exactly one group, so the counts add up to the total.
    return { transactions: totals.reduce((sum, t) => sum + t.transactions, 0), totals };
  }

  /**
   * Counts the transactions matching the filters per day, oldest first. Like the statistics, it
   * reads every matching row, so its cost grows with the range.
   *
   * @param query Validated filters and the time zone whose midnight starts a day.
   * @returns One entry per day that has any.
   */
  async dailyTransactions(
    query: DailyLedgerTransactionsQueryDto,
  ): Promise<DailyLedgerTransactionsDto[]> {
    const qb = this.transactions
      .createQueryBuilder('t')
      // AT TIME ZONE gives the local time there, so a day is cut at that zone's midnight, also
      // when its clocks change. As text: a JS Date would move it back to another time zone.
      .select(`to_char(t.createdAt AT TIME ZONE :timeZone, 'YYYY-MM-DD')`, 'day')
      .addSelect('COUNT(*)', 'count')
      .setParameter('timeZone', query.timeZone)
      .groupBy('day')
      .orderBy('day');
    applyTransactionFilters(qb, query);
    const rows = await qb.getRawMany<{ day: string; count: string }>();
    return rows.map((row) => ({ day: row.day, count: Number(row.count) }));
  }

  /**
   * Returns one ledger transaction with its postings and their account types.
   *
   * @param id The ledger transaction's id (UUID).
   * @returns The transaction, debits first.
   * @throws NotFoundException when no transaction has this id.
   */
  async findById(id: string): Promise<LedgerTransactionDetailDto> {
    const row = await this.transactions.findOneBy({ id });
    if (!row) {
      throw new NotFoundException('Ledger transaction not found');
    }
    const postings = await this.postings.find({
      where: { ledgerTransactionId: id },
      relations: { account: true },
      // Debits (positive) first, then by id so the order is stable.
      order: { amountMinor: 'DESC', id: 'ASC' },
    });
    return {
      ...this.toSummary(row),
      postings: postings.map((p): LedgerPostingDto => ({
        id: p.id,
        accountId: p.accountId,
        // The FK guarantees the account exists; the relation is loaded above.
        accountType: p.account!.type,
        amountMinor: p.amountMinor,
        currency: p.currency,
      })),
    };
  }

  /**
   * Lists merchants with their accounts and balances, one page of merchants at a time.
   *
   * Two queries. The first finds the page's merchants, in merchant_id order: the unique
   * (merchant_id, type, currency) index serves both that order and "after the cursor". The
   * second sums the postings of those merchants' accounts only, not of the whole ledger.
   *
   * The cursor is the id of one of the last merchant's accounts, not the merchant id itself:
   * the shared cursor helpers carry a UUID.
   *
   * @param query Validated filters, page size (in merchants) and cursor.
   * @returns The page and the cursor for the next one (null on the last page).
   * @throws BadRequestException when the cursor is malformed or points at no account.
   * @throws Error when a balance exceeds Number.MAX_SAFE_INTEGER (it would lose precision).
   */
  async listMerchants(query: ListLedgerMerchantsQueryDto): Promise<ListLedgerMerchantsResponseDto> {
    const limit = query.limit ?? DEFAULT_PAGE_SIZE;

    const merchantsQuery = this.accounts
      .createQueryBuilder('a')
      .select('a.merchantId', 'merchantId')
      .groupBy('a.merchantId')
      .orderBy('a.merchantId')
      .limit(limit + 1);
    applyAccountFilters(merchantsQuery, query);
    if (query.cursor !== undefined) {
      const last = await this.accounts.findOneBy({ id: decodeCursor(query.cursor) });
      if (!last) {
        throw new BadRequestException('Invalid cursor');
      }
      merchantsQuery.andWhere('a.merchantId > :after', { after: last.merchantId });
    }
    const found = await merchantsQuery.getRawMany<{ merchantId: string }>();
    const hasMore = found.length > limit;
    const merchantIds = found.slice(0, limit).map((row) => row.merchantId);
    if (merchantIds.length === 0) {
      return { items: [], nextCursor: null };
    }

    const accountsQuery = this.accounts
      .createQueryBuilder('a')
      .select('a.id', 'accountId')
      .addSelect('a.merchantId', 'merchantId')
      .addSelect('a.type', 'type')
      .addSelect('a.currency', 'currency')
      .addSelect('a.createdAt', 'createdAt')
      .addSelect('COALESCE(SUM(p.amountMinor), 0)', 'balance')
      .addSelect('COUNT(p.id)', 'postings')
      // LEFT JOIN: an account without postings is still listed, with 0.
      .leftJoin(LedgerPostingEntity, 'p', 'p.accountId = a.id AND p.merchantId = a.merchantId')
      .where('a.merchantId IN (:...merchantIds)', { merchantIds })
      .groupBy('a.id')
      .orderBy('a.merchantId')
      .addOrderBy('a.currency')
      .addOrderBy('a.type');
    applyAccountFilters(accountsQuery, query);
    const rows = await accountsQuery.getRawMany<{
      accountId: string;
      merchantId: string;
      type: LedgerAccountType;
      currency: string;
      createdAt: Date;
      balance: string; // pg returns SUM and COUNT as strings
      postings: string;
    }>();

    // The rows are sorted by merchant, and a Map keeps insertion order.
    const merchants = new Map<string, LedgerMerchantDto>();
    for (const row of rows) {
      const merchant = merchants.get(row.merchantId) ?? {
        merchantId: row.merchantId,
        createdAt: row.createdAt,
        accounts: [],
      };
      if (row.createdAt < merchant.createdAt) {
        merchant.createdAt = row.createdAt;
      }
      merchant.accounts.push({
        accountId: row.accountId,
        type: row.type,
        currency: row.currency,
        balanceMinor: toSafeInteger(row.balance),
        postingCount: toSafeInteger(row.postings),
      });
      merchants.set(row.merchantId, merchant);
    }

    const lastAccount = rows.at(-1);
    return {
      items: [...merchants.values()],
      nextCursor: hasMore && lastAccount ? encodeCursor(lastAccount.accountId) : null,
    };
  }

  /**
   * Counts the accounts matching the filters and sums their balances per type and currency.
   * Summing reads every posting of those accounts, so its cost grows with the ledger; the
   * console requests it apart from the list for that reason.
   *
   * @param filters Validated filters, the same as the list's.
   * @returns The counts, and one total per type and currency.
   * @throws Error when a total exceeds Number.MAX_SAFE_INTEGER (it would lose precision).
   */
  async accountStats(filters: LedgerAccountFiltersDto): Promise<LedgerAccountStatsDto> {
    const countQuery = this.accounts
      .createQueryBuilder('a')
      .select('COUNT(*)', 'accounts')
      .addSelect('COUNT(DISTINCT a.merchantId)', 'merchants');
    applyAccountFilters(countQuery, filters);

    const totalsQuery = this.accounts
      .createQueryBuilder('a')
      .select('a.type', 'type')
      .addSelect('a.currency', 'currency')
      .addSelect('COALESCE(SUM(p.amountMinor), 0)', 'balance')
      // LEFT JOIN: an account without postings still counts, as 0.
      .leftJoin(LedgerPostingEntity, 'p', 'p.accountId = a.id AND p.merchantId = a.merchantId')
      .groupBy('a.type')
      .addGroupBy('a.currency')
      .orderBy('a.currency')
      .addOrderBy('a.type');
    applyAccountFilters(totalsQuery, filters);

    // pg returns COUNT and SUM as strings.
    const [counts, totals] = await Promise.all([
      countQuery.getRawOne<{ accounts: string; merchants: string }>(),
      totalsQuery.getRawMany<{ type: LedgerAccountType; currency: string; balance: string }>(),
    ]);
    return {
      accounts: toSafeInteger(counts?.accounts ?? '0'),
      merchants: toSafeInteger(counts?.merchants ?? '0'),
      totals: totals.map(({ type, currency, balance }) => ({
        type,
        currency,
        balanceMinor: toSafeInteger(balance),
      })),
    };
  }

  /**
   * A merchant's balance per account: SUM of its postings. Nothing stores a balance; it is
   * always derived from the append-only postings (CLAUDE.md domain rule). Accounts without
   * postings show 0. Both tables are filtered on merchant_id, the tenant.
   *
   * @param merchantId The merchant (tenant).
   * @returns Every account of the merchant with its balance; empty when it has none.
   * @throws Error when a balance exceeds Number.MAX_SAFE_INTEGER (it would lose precision).
   */
  async merchantBalances(merchantId: string): Promise<MerchantBalancesDto> {
    const rows = await this.transactions.query<BalanceRow[]>(
      `SELECT a.id AS account_id, a.type, a.currency,
              COALESCE(SUM(p.amount_minor), 0)::text AS balance_minor,
              COUNT(p.id)::text AS posting_count
         FROM ledger_accounts a
         LEFT JOIN ledger_postings p ON p.account_id = a.id AND p.merchant_id = a.merchant_id
        WHERE a.merchant_id = $1
        GROUP BY a.id, a.type, a.currency
        ORDER BY a.currency, a.type`,
      [merchantId],
    );
    return {
      merchantId,
      accounts: rows.map((row): AccountBalanceDto => ({
        accountId: row.account_id,
        type: row.type,
        currency: row.currency,
        balanceMinor: toSafeInteger(row.balance_minor),
        postingCount: toSafeInteger(row.posting_count),
      })),
    };
  }

  /**
   * Maps an entity to the response shape, field by field, so a column added to the entity
   * is never exposed by accident.
   *
   * @param row The entity.
   * @returns The summary DTO.
   */
  private toSummary(row: LedgerTransactionEntity): LedgerTransactionSummaryDto {
    return {
      id: row.id,
      merchantId: row.merchantId,
      provider: row.provider,
      eventId: row.eventId,
      providerTransactionId: row.providerTransactionId,
      operation: row.operation,
      amountMinor: row.amountMinor,
      currency: row.currency,
      occurredAt: row.occurredAt,
      createdAt: row.createdAt,
    };
  }
}

/**
 * Converts a SQL integer (as text) to a JS number, refusing values a double can't hold
 * exactly: a wrong balance is worse than an error.
 *
 * @param value Integer as text, e.g. from SUM(bigint)::text.
 * @returns The number.
 * @throws Error when it isn't a safe integer.
 */
export function toSafeInteger(value: string): number {
  const n = Number(value);
  if (!Number.isSafeInteger(n)) {
    throw new Error(`integer out of the safe range: ${value.length} digits`);
  }
  return n;
}

/**
 * Adds the filters that are set to a query on ledger_accounts, aliased `a`. Shared by the
 * list and the statistics, so both always describe the same accounts.
 *
 * @param qb The query to add WHERE conditions to.
 * @param filters Validated filters.
 */
function applyAccountFilters(
  qb: SelectQueryBuilder<LedgerAccountEntity>,
  filters: LedgerAccountFiltersDto,
): void {
  if (filters.merchantId !== undefined) {
    qb.andWhere('a.merchantId = :merchantId', { merchantId: filters.merchantId });
  }
  if (filters.type !== undefined) {
    qb.andWhere('a.type = :type', { type: filters.type });
  }
  if (filters.currency !== undefined) {
    qb.andWhere('a.currency = :currency', { currency: filters.currency });
  }
  if (filters.createdFrom !== undefined) {
    qb.andWhere('a.createdAt >= :createdFrom', { createdFrom: new Date(filters.createdFrom) });
  }
  if (filters.createdTo !== undefined) {
    qb.andWhere('a.createdAt < :createdTo', { createdTo: new Date(filters.createdTo) });
  }
}

/**
 * Adds the filters that are set to a query on ledger_transactions, aliased `t`. Shared by the
 * list and the statistics, so both always describe the same transactions.
 *
 * @param qb The query to add WHERE conditions to.
 * @param filters Validated filters.
 */
function applyTransactionFilters(
  qb: SelectQueryBuilder<LedgerTransactionEntity>,
  filters: LedgerTransactionFiltersDto,
): void {
  // Parameters, never string concatenation: values come from the query string.
  if (filters.merchantId !== undefined) {
    qb.andWhere('t.merchantId = :merchantId', { merchantId: filters.merchantId });
  }
  if (filters.provider !== undefined) {
    qb.andWhere('t.provider = :provider', { provider: filters.provider });
  }
  if (filters.eventId !== undefined) {
    qb.andWhere('t.eventId = :eventId', { eventId: filters.eventId });
  }
  if (filters.providerTransactionId !== undefined) {
    qb.andWhere('t.providerTransactionId = :providerTransactionId', {
      providerTransactionId: filters.providerTransactionId,
    });
  }
  if (filters.operation !== undefined) {
    qb.andWhere('t.operation = :operation', { operation: filters.operation });
  }
  if (filters.currency !== undefined) {
    qb.andWhere('t.currency = :currency', { currency: filters.currency });
  }
  if (filters.createdFrom !== undefined) {
    qb.andWhere('t.createdAt >= :createdFrom', { createdFrom: new Date(filters.createdFrom) });
  }
  if (filters.createdTo !== undefined) {
    qb.andWhere('t.createdAt < :createdTo', { createdTo: new Date(filters.createdTo) });
  }
}
