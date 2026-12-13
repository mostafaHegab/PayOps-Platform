import { Injectable, Logger } from '@nestjs/common';
import {
  InjectRepository,
  type MoneyMovingOperation,
  type WebhookEventMessage,
} from '@payops/common';
import type { EntityManager, Repository } from 'typeorm';
import {
  InboxMessageEntity,
  LedgerAccountEntity,
  LedgerPostingEntity,
  LedgerTransactionEntity,
} from './entities';
import { type LedgerAccountType, RecordOutcome } from './enums';
import { postingsFor } from './posting-rules';

/** Inbox `consumer` value for this service's webhook-event consumer. */
export const LEDGER_WEBHOOK_CONSUMER = 'ledger-worker.webhook-events';

/** A validated money-moving webhook event (see isMoneyMovingEvent). */
export type MoneyMovingEvent = WebhookEventMessage & { operation: MoneyMovingOperation };

export interface RecordResult {
  outcome: RecordOutcome;
  /** The new ledger transaction; absent for a duplicate. */
  ledgerTransactionId?: string;
}

/** Raw row of an INSERT ... RETURNING (column names, not entity properties). */
interface ReturnedId {
  id: string;
}

@Injectable()
export class LedgerService {
  private readonly logger = new Logger(LedgerService.name);

  /**
   * @param transactions Repository for ledger_transactions; its manager opens the database
   *   transaction that every write of an event shares.
   */
  constructor(
    @InjectRepository(LedgerTransactionEntity)
    private readonly transactions: Repository<LedgerTransactionEntity>,
  ) {}

  /**
   * Records one money-moving event exactly once: the inbox row, the ledger transaction and
   * its two postings, all in one database transaction. Either all of it commits or none.
   *
   * Exactly once on top of at-least-once delivery: the first statement inserts
   * (consumer, message_id) into the inbox with ON CONFLICT DO NOTHING.
   * - Redelivery after a commit (the worker died before acking): the row exists, nothing is
   *   inserted, and the event is reported as a duplicate to ack.
   * - Two workers with the same message at once: the second INSERT waits on the first's
   *   uncommitted row in the primary key, then conflicts (first committed) or inserts (first
   *   rolled back). No SELECT-then-INSERT window.
   *
   * Accounts are created on first use, in a fixed order (sorted by type). Two transactions
   * creating the same new accounts in opposite orders (a purchase debits clearing first, a
   * refund debits payable first) could otherwise each lock one and wait for the other: a
   * deadlock.
   *
   * The postings sum to zero by construction (postingsFor); the deferred trigger on
   * ledger_postings checks it again at COMMIT, so a bug can't commit an unbalanced entry.
   *
   * @param event A validated money-moving event.
   * @param messageId The message id (`<provider>:<event_id>`), the inbox key.
   * @returns Recorded with the new ledger transaction's id, or Duplicate.
   * @throws Whatever the database throws; the transaction is rolled back and nothing of it
   *   is kept, so the message can be retried.
   */
  async recordWebhookEvent(event: MoneyMovingEvent, messageId: string): Promise<RecordResult> {
    return this.transactions.manager.transaction(async (manager) => {
      const inbox = await manager
        .createQueryBuilder()
        .insert()
        .into(InboxMessageEntity)
        .values({ consumer: LEDGER_WEBHOOK_CONSUMER, messageId })
        .orIgnore()
        .returning(['message_id'])
        .execute();
      if ((inbox.raw as unknown[]).length === 0) {
        return { outcome: RecordOutcome.Duplicate };
      }

      const lines = postingsFor(event.operation, event.amountMinor);
      const accountIds = new Map<LedgerAccountType, string>();
      for (const type of [...new Set(lines.map((l) => l.accountType))].sort()) {
        accountIds.set(type, await this.accountId(manager, event.merchantId, type, event.currency));
      }

      const inserted = await manager
        .createQueryBuilder()
        .insert()
        .into(LedgerTransactionEntity)
        .values({
          merchantId: event.merchantId,
          provider: event.provider,
          eventId: event.eventId,
          providerTransactionId: event.transactionId,
          operation: event.operation,
          amountMinor: event.amountMinor,
          currency: event.currency,
          occurredAt: event.occurredAt === null ? null : new Date(event.occurredAt),
        })
        .returning(['id'])
        .execute();
      const [transaction] = inserted.raw as ReturnedId[];
      if (!transaction) {
        throw new Error('INSERT into ledger_transactions returned no id');
      }

      await manager
        .createQueryBuilder()
        .insert()
        .into(LedgerPostingEntity)
        .values(
          lines.map((line) => ({
            ledgerTransactionId: transaction.id,
            accountId: accountIds.get(line.accountType),
            merchantId: event.merchantId,
            amountMinor: line.amountMinor,
            currency: event.currency,
          })),
        )
        .execute();

      this.logger.log(
        {
          message_id: messageId,
          ledger_transaction_id: transaction.id,
          operation: event.operation,
        },
        'ledger transaction recorded',
      );
      return { outcome: RecordOutcome.Recorded, ledgerTransactionId: transaction.id };
    });
  }

  /**
   * Returns the id of a merchant's account of one type and currency, creating it if needed.
   * INSERT ... ON CONFLICT DO NOTHING, then SELECT: under READ COMMITTED the SELECT is a new
   * statement, so it sees an account another transaction has just committed (the INSERT
   * waited for that transaction and then conflicted).
   *
   * @param manager The surrounding transaction.
   * @param merchantId The tenant.
   * @param type Account type.
   * @param currency ISO 4217 code.
   * @returns The account id.
   * @throws EntityNotFoundError if the account is missing right after the insert (can't
   *   happen unless something deletes accounts concurrently).
   */
  private async accountId(
    manager: EntityManager,
    merchantId: string,
    type: LedgerAccountType,
    currency: string,
  ): Promise<string> {
    await manager
      .createQueryBuilder()
      .insert()
      .into(LedgerAccountEntity)
      .values({ merchantId, type, currency })
      .orIgnore()
      .execute();
    const account = await manager.findOneOrFail(LedgerAccountEntity, {
      select: { id: true },
      where: { merchantId, type, currency },
    });
    return account.id;
  }
}
