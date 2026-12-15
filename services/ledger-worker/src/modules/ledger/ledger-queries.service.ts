import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository, decodeCursor, encodeCursor } from '@payops/common';
import type { Repository } from 'typeorm';
import {
  type AccountBalanceDto,
  DEFAULT_PAGE_SIZE,
  type LedgerPostingDto,
  type LedgerTransactionDetailDto,
  type LedgerTransactionSummaryDto,
  type ListLedgerTransactionsQueryDto,
  type ListLedgerTransactionsResponseDto,
  type MerchantBalancesDto,
} from './dto';
import { LedgerPostingEntity, LedgerTransactionEntity } from './entities';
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
   */
  constructor(
    @InjectRepository(LedgerTransactionEntity)
    private readonly transactions: Repository<LedgerTransactionEntity>,
    @InjectRepository(LedgerPostingEntity)
    private readonly postings: Repository<LedgerPostingEntity>,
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

    // Parameters, never string concatenation: values come from the query string.
    if (query.merchantId !== undefined) {
      qb.andWhere('t.merchantId = :merchantId', { merchantId: query.merchantId });
    }
    if (query.provider !== undefined) {
      qb.andWhere('t.provider = :provider', { provider: query.provider });
    }
    if (query.eventId !== undefined) {
      qb.andWhere('t.eventId = :eventId', { eventId: query.eventId });
    }
    if (query.providerTransactionId !== undefined) {
      qb.andWhere('t.providerTransactionId = :providerTransactionId', {
        providerTransactionId: query.providerTransactionId,
      });
    }
    if (query.operation !== undefined) {
      qb.andWhere('t.operation = :operation', { operation: query.operation });
    }
    if (query.createdFrom !== undefined) {
      qb.andWhere('t.createdAt >= :createdFrom', { createdFrom: new Date(query.createdFrom) });
    }
    if (query.createdTo !== undefined) {
      qb.andWhere('t.createdAt < :createdTo', { createdTo: new Date(query.createdTo) });
    }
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
