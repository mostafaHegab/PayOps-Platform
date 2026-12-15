import {
  Check,
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  Unique,
} from 'typeorm';
import type { MoneyMovingOperation } from '@payops/common';

/**
 * One ledger transaction per money-moving webhook event: the event that caused it, and the
 * postings (LedgerPostingEntity) that must sum to zero. Append-only: a database trigger
 * rejects UPDATE and DELETE (migration CreateLedger).
 */
@Entity('ledger_transactions')
// One transaction per event, whatever the message id: a second guard behind the inbox.
@Unique('uq_ledger_transactions_provider_event', ['provider', 'eventId'])
// The ops console looks up everything for one payment of one merchant.
@Index('idx_ledger_transactions_merchant_payment', ['merchantId', 'providerTransactionId'])
// Keyset pagination of the transaction list: ORDER BY created_at DESC, id DESC.
@Index('idx_ledger_transactions_created_at_id', ['createdAt', 'id'])
@Check(
  'chk_ledger_transactions_operation',
  `"operation" IN ('purchase','capture','refund','chargeback')`,
)
@Check('chk_ledger_transactions_amount_minor', `"amount_minor" > 0`)
export class LedgerTransactionEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'merchant_id', type: 'varchar', length: 128 })
  merchantId!: string;

  @Column({ type: 'varchar', length: 128 })
  provider!: string;

  /** The provider's event id, from the webhook. */
  @Column({ name: 'event_id', type: 'varchar', length: 128 })
  eventId!: string;

  /** The provider's payment reference (the webhook's transaction_id), not this row's id. */
  @Column({ name: 'provider_transaction_id', type: 'varchar', length: 128 })
  providerTransactionId!: string;

  @Column({ type: 'varchar', length: 16 })
  operation!: MoneyMovingOperation;

  /** The event's amount (positive, minor units); the postings carry the signed amounts. */
  @Column({
    name: 'amount_minor',
    type: 'bigint',
    transformer: { to: (v: number): number => v, from: (v: string): number => Number(v) },
  })
  amountMinor!: number;

  @Column({ type: 'char', length: 3 })
  currency!: string;

  /** When the provider says it happened (unsigned, informational). */
  @Column({ name: 'occurred_at', type: 'timestamptz', nullable: true })
  occurredAt!: Date | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;
}
