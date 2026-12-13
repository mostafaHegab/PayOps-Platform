import { CreateDateColumn, Entity, PrimaryColumn } from 'typeorm';

/**
 * Inbox: one row per message a consumer has processed, written in the same database
 * transaction as the message's effects. A redelivered message hits the primary key and is
 * skipped, so processing is idempotent even though RabbitMQ delivers at least once. Rows
 * are permanent (webhook signatures never expire, ADR 0001), so a replay years later is
 * still recognised.
 */
@Entity('inbox_messages')
export class InboxMessageEntity {
  /** Which consumer processed it, so one table serves several consumers. */
  @PrimaryColumn({ type: 'varchar', length: 100 })
  consumer!: string;

  /** The message id (`<provider>:<event_id>` for webhook events). */
  @PrimaryColumn({ name: 'message_id', type: 'varchar', length: 300 })
  messageId!: string;

  @CreateDateColumn({ name: 'processed_at', type: 'timestamptz' })
  processedAt!: Date;
}
