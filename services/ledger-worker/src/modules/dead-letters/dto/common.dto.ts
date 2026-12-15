import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsEnum, IsISO8601, IsOptional, IsString, Length } from 'class-validator';
import { FailedMessageStatus } from '../enums';

/** A dead letter without its body and headers: one row of the list. */
export class FailedMessageSummaryDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({
    description: 'The queue it failed in; a requeue sends it back there.',
    example: 'ledger-worker.webhook-events',
  })
  sourceQueue!: string;

  @ApiProperty({ type: String, nullable: true, example: 'mockpay:evt_01JF3Z8Q2M7X' })
  messageId!: string | null;

  @ApiProperty({
    description:
      'not-retryable (invalid message or data error), retries-exhausted, or RabbitMQ’s own ' +
      'reason (rejected: the consumer nacked it, e.g. a body that is not JSON).',
    example: 'retries-exhausted',
  })
  reason!: string;

  @ApiProperty({
    type: String,
    nullable: true,
    description: "The last error's name and message.",
    example: 'QueryFailedError: deadlock detected',
  })
  lastError!: string | null;

  @ApiProperty({ type: Number, nullable: true, description: 'Failed deliveries.', example: 5 })
  attempts!: number | null;

  @ApiProperty({ enum: FailedMessageStatus, enumName: 'FailedMessageStatus' })
  status!: FailedMessageStatus;

  @ApiProperty({ type: String, format: 'date-time' })
  deadLetteredAt!: Date;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  requeuedAt!: Date | null;
}

/** Filters of the list and its statistics. Every one is optional; they combine with AND. */
export class DeadLetterFiltersDto {
  @ApiPropertyOptional({ enum: FailedMessageStatus, enumName: 'FailedMessageStatus' })
  @IsOptional()
  @IsEnum(FailedMessageStatus)
  status?: FailedMessageStatus;

  @ApiPropertyOptional({ example: 'mockpay:evt_01JF3Z8Q2M7X' })
  @IsOptional()
  @IsString()
  @Length(1, 300)
  messageId?: string;

  @ApiPropertyOptional({
    format: 'date-time',
    description: 'Dead-lettered at or after this time (inclusive).',
  })
  @IsOptional()
  @IsISO8601({ strict: true })
  deadLetteredFrom?: string;

  @ApiPropertyOptional({
    format: 'date-time',
    description: 'Dead-lettered before this time (exclusive).',
  })
  @IsOptional()
  @IsISO8601({ strict: true })
  deadLetteredTo?: string;
}
