import { Check, Column, CreateDateColumn, Entity, PrimaryGeneratedColumn, Unique } from 'typeorm';
import type { LedgerAccountType } from '../enums';

/**
 * One account per (merchant, type, currency), created the first time it's needed. Holds no
 * balance column: balances are derived from postings (CLAUDE.md domain rule).
 *
 * Names of constraints and indexes match the migration, so `migration:generate` sees no
 * difference.
 */
@Entity('ledger_accounts')
@Unique('uq_ledger_accounts_merchant_type_currency', ['merchantId', 'type', 'currency'])
@Check('chk_ledger_accounts_type', `"type" IN ('provider_clearing','merchant_payable')`)
export class LedgerAccountEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  /** The tenant: every query filters on it. */
  @Column({ name: 'merchant_id', type: 'varchar', length: 128 })
  merchantId!: string;

  @Column({ type: 'varchar', length: 32 })
  type!: LedgerAccountType;

  @Column({ type: 'char', length: 3 })
  currency!: string;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;
}
