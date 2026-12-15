import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsEnum, IsISO8601, IsOptional, IsString, Length } from 'class-validator';
import { WebhookEventSource, WebhookOperation, WebhookStatus } from '../enums';

/**
 * A stored webhook event without its metadata: one row of the list, and the base of the
 * detail response. Our own API, so the JSON keys are camelCase (only the provider's inbound
 * body keeps its snake_case wire format).
 */
export class WebhookEventSummaryDto {
  @ApiProperty({ format: 'uuid', example: '3f0c2a8e-7b1d-4c55-9a51-0f6f1f7c2d10' })
  id!: string;

  @ApiProperty({ example: 'mockpay' })
  provider!: string;

  @ApiProperty({ example: 'evt_01JF3Z8Q2M7X' })
  eventId!: string;

  @ApiProperty({ example: 'mrc_1001' })
  merchantId!: string;

  @ApiProperty({ example: 'txn_8842100391' })
  transactionId!: string;

  @ApiProperty({ enum: WebhookOperation, enumName: 'WebhookOperation' })
  operation!: WebhookOperation;

  @ApiProperty({ enum: WebhookStatus, enumName: 'WebhookStatus' })
  status!: WebhookStatus;

  @ApiProperty({ description: 'Minor units of `currency` (cents for USD).', example: 15000 })
  amountMinor!: number;

  @ApiProperty({ example: 'USD' })
  currency!: string;

  @ApiProperty({ example: 'ORD-2026-000123' })
  merchantOrderId!: string;

  @ApiProperty({
    type: String,
    format: 'date-time',
    nullable: true,
    description: 'From the provider, unsigned; informational only.',
  })
  occurredAt!: Date | null;

  @ApiProperty({
    enum: WebhookEventSource,
    enumName: 'WebhookEventSource',
    description: 'provider: a signed webhook; manual: created by operations staff.',
  })
  source!: WebhookEventSource;

  @ApiProperty({ type: String, format: 'date-time', description: 'When we stored it.' })
  receivedAt!: Date;
}

/** Filters of the list and of the statistics. All optional; they combine with AND. */
export class WebhookEventFiltersDto {
  @ApiPropertyOptional({ example: 'mockpay' })
  @IsOptional()
  @IsString()
  @Length(1, 128)
  provider?: string;

  @ApiPropertyOptional({ example: 'mrc_1001' })
  @IsOptional()
  @IsString()
  @Length(1, 128)
  merchantId?: string;

  @ApiPropertyOptional({ example: 'txn_8842100391' })
  @IsOptional()
  @IsString()
  @Length(1, 128)
  transactionId?: string;

  @ApiPropertyOptional({ enum: WebhookOperation, enumName: 'WebhookOperation' })
  @IsOptional()
  @IsEnum(WebhookOperation)
  operation?: WebhookOperation;

  @ApiPropertyOptional({ enum: WebhookStatus, enumName: 'WebhookStatus' })
  @IsOptional()
  @IsEnum(WebhookStatus)
  status?: WebhookStatus;

  @ApiPropertyOptional({ enum: WebhookEventSource, enumName: 'WebhookEventSource' })
  @IsOptional()
  @IsEnum(WebhookEventSource)
  source?: WebhookEventSource;

  @ApiPropertyOptional({
    format: 'date-time',
    description: 'Received at or after this time (inclusive).',
    example: '2026-12-01T00:00:00Z',
  })
  @IsOptional()
  @IsISO8601({ strict: true })
  receivedFrom?: string;

  @ApiPropertyOptional({
    format: 'date-time',
    description: 'Received before this time (exclusive).',
    example: '2026-12-02T00:00:00Z',
  })
  @IsOptional()
  @IsISO8601({ strict: true })
  receivedTo?: string;
}
