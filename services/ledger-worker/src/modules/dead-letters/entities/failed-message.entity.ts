import { Check, Column, Entity, Index, PrimaryColumn } from 'typeorm';
import { FailedMessageStatus } from '../enums';

/**
 * A message that landed in a DLQ, moved here by DeadLettersConsumer so operations staff can
 * list, inspect and requeue it over HTTP. RabbitMQ can't list a queue without taking the
 * messages off it, and a queue has no "status" or search; a table has both.
 *
 * The id is the message's x-dead-letter-id header when it has one (set by the consumer that
 * dead-lettered it), so a redelivered DLQ message inserts nothing the second time.
 */
@Entity('failed_messages')
// Keyset pagination of the list: ORDER BY dead_lettered_at DESC, id DESC.
@Index('idx_failed_messages_dead_lettered_at_id', ['deadLetteredAt', 'id'])
@Check('chk_failed_messages_status', `"status" IN ('pending','requeued')`)
export class FailedMessageEntity {
  @PrimaryColumn({ type: 'uuid' })
  id!: string;

  /** The queue the message failed in, and where a requeue sends it. */
  @Column({ name: 'source_queue', type: 'varchar', length: 255 })
  sourceQueue!: string;

  /** AMQP message id (`<provider>:<event_id>` for webhook events), if it had one. */
  @Column({ name: 'message_id', type: 'varchar', length: 300, nullable: true })
  messageId!: string | null;

  /** x-dead-letter-reason (not-retryable, retries-exhausted), or RabbitMQ's (rejected, ...). */
  @Column({ type: 'varchar', length: 64 })
  reason!: string;

  /** x-last-error: the error's name and message, without values. */
  @Column({ name: 'last_error', type: 'varchar', length: 300, nullable: true })
  lastError!: string | null;

  /** Failed deliveries (x-retry-attempt), if known. */
  @Column({ type: 'int', nullable: true })
  attempts!: number | null;

  /** AMQP headers as delivered, x-death included. */
  @Column({ type: 'jsonb' })
  headers!: object;

  /** The body as delivered (UTF-8 text): kept even when it isn't JSON. */
  @Column({ type: 'text' })
  body!: string;

  @Column({ type: 'varchar', length: 16, default: FailedMessageStatus.Pending })
  status!: FailedMessageStatus;

  @Column({ name: 'dead_lettered_at', type: 'timestamptz', default: () => 'now()' })
  deadLetteredAt!: Date;

  @Column({ name: 'requeued_at', type: 'timestamptz', nullable: true })
  requeuedAt!: Date | null;
}
