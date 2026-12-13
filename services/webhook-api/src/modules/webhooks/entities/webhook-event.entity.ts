import {
  Check,
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  Unique,
} from 'typeorm';
import { WebhookEventSource, type WebhookOperation, type WebhookStatus } from '../enums';

/**
 * One row per unique (provider, event_id). The unique constraint makes duplicate-detection
 * atomic: a single INSERT ... ON CONFLICT DO NOTHING either inserts the row or skips it —
 * no separate SELECT needed.
 *
 * Properties are camelCase; every multi-word column is snake_case, mapped with
 * `@Column({ name })`. @Unique/@Index list property names; @Check takes raw SQL, so it uses
 * column names.
 *
 * amount_minor is stored as BIGINT and read back as a string by the pg driver. The
 * transformer converts it to a JS number; the DTO already enforces the value is at most
 * Number.MAX_SAFE_INTEGER, so precision is never lost.
 *
 * operation and status are VARCHAR + CHECK rather than a Postgres enum type: adding a value
 * is a one-line constraint change, and it avoids TypeORM's auto-named enum types
 * (`webhook_events_operation_enum`) in migrations.
 */
@Entity('webhook_events')
@Unique('uq_webhook_events_provider_event', ['provider', 'eventId'])
// Keyset pagination of the event list: ORDER BY received_at DESC, id DESC.
@Index('idx_webhook_events_received_at_id', ['receivedAt', 'id'])
// Same constraints as the migration, declared here so `migration:generate` doesn't try to
// drop them. The DTO is the first line of defence; these stop bad rows from any other writer.
@Check(
  'chk_webhook_events_operation',
  `"operation" IN ('purchase','authorize','capture','refund','void','chargeback')`,
)
@Check('chk_webhook_events_status', `"status" IN ('pending','succeeded','failed')`)
@Check('chk_webhook_events_amount_minor', `"amount_minor" >= 0`)
@Check('chk_webhook_events_source', `"source" IN ('provider','manual')`)
export class WebhookEventEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  /** URL path parameter (:provider). Part of the deduplication key. */
  @Column({ type: 'varchar', length: 128 })
  provider!: string;

  /** Provider's event identifier. Part of the deduplication key. */
  @Column({ name: 'event_id', type: 'varchar', length: 128 })
  eventId!: string;

  @Column({ name: 'merchant_id', type: 'varchar', length: 128 })
  merchantId!: string;

  @Column({ name: 'transaction_id', type: 'varchar', length: 128 })
  transactionId!: string;

  @Column({ type: 'varchar', length: 16 })
  operation!: WebhookOperation;

  @Column({ type: 'varchar', length: 16 })
  status!: WebhookStatus;

  /**
   * Postgres BIGINT → JS string by default. The transformer restores it to a number.
   * Safe because the DTO caps the value at Number.MAX_SAFE_INTEGER.
   */
  @Column({
    name: 'amount_minor',
    type: 'bigint',
    transformer: { to: (v: number): number => v, from: (v: string): number => Number(v) },
  })
  amountMinor!: number;

  @Column({ type: 'char', length: 3 })
  currency!: string;

  @Column({ name: 'merchant_order_id', type: 'varchar', length: 128 })
  merchantOrderId!: string;

  /** Optional; the DTO receives it as an ISO 8601 string — convert to Date before storing. */
  @Column({ name: 'occurred_at', type: 'timestamptz', nullable: true })
  occurredAt!: Date | null;

  /** Arbitrary provider metadata, stored as-is. Never used for money or state. */
  @Column({ type: 'jsonb', nullable: true })
  // `object`, not Record<string, unknown>: TypeORM's insert typing (QueryDeepPartialEntity)
  // recurses into the value type and can't handle `unknown`.
  metadata!: object | null;

  /** provider: a signed webhook; manual: created by operations staff (POST /webhook-events). */
  @Column({ type: 'varchar', length: 16, default: WebhookEventSource.Provider })
  source!: WebhookEventSource;

  /** Filled by the database on INSERT; never set by application code. */
  @CreateDateColumn({ name: 'received_at', type: 'timestamptz' })
  receivedAt!: Date;
}
