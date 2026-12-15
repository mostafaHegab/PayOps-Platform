import {
  Check,
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { LedgerAccountEntity } from './ledger-account.entity';
import { LedgerTransactionEntity } from './ledger-transaction.entity';

/**
 * One line of a ledger transaction: a signed amount on one account. Positive = debit,
 * negative = credit, never zero. The postings of a transaction sum to zero, per currency;
 * a deferred constraint trigger checks it at COMMIT (migration CreateLedger), so a
 * transaction can insert its lines one by one. Append-only, like ledger_transactions.
 *
 * Signed amounts rather than a debit/credit column: "sums to zero" is a plain SUM, and a
 * balance is a SUM too, with no CASE on a direction column that could be forgotten.
 */
@Entity('ledger_postings')
@Index('idx_ledger_postings_ledger_transaction', ['ledgerTransactionId'])
// Balances: SUM(amount_minor) per account.
@Index('idx_ledger_postings_account', ['accountId'])
@Check('chk_ledger_postings_amount_minor', `"amount_minor" <> 0`)
export class LedgerPostingEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'ledger_transaction_id', type: 'uuid' })
  ledgerTransactionId!: string;

  @ManyToOne(() => LedgerTransactionEntity, { onDelete: 'NO ACTION' })
  @JoinColumn({
    name: 'ledger_transaction_id',
    foreignKeyConstraintName: 'fk_ledger_postings_ledger_transaction',
  })
  ledgerTransaction?: LedgerTransactionEntity;

  @Column({ name: 'account_id', type: 'uuid' })
  accountId!: string;

  @ManyToOne(() => LedgerAccountEntity, { onDelete: 'NO ACTION' })
  @JoinColumn({ name: 'account_id', foreignKeyConstraintName: 'fk_ledger_postings_account' })
  account?: LedgerAccountEntity;

  /** Copied from the transaction so tenant-filtered queries don't need a join. */
  @Column({ name: 'merchant_id', type: 'varchar', length: 128 })
  merchantId!: string;

  /** Signed minor units: positive = debit, negative = credit. */
  @Column({
    name: 'amount_minor',
    type: 'bigint',
    transformer: { to: (v: number): number => v, from: (v: string): number => Number(v) },
  })
  amountMinor!: number;

  @Column({ type: 'char', length: 3 })
  currency!: string;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;
}
