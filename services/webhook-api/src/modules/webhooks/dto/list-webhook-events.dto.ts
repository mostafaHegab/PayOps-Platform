import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsEnum, IsISO8601, IsInt, IsOptional, IsString, Length, Max, Min } from 'class-validator';
import { WebhookEventSource, WebhookOperation, WebhookStatus } from '../enums';
import { WebhookEventSummaryDto } from './common.dto';

export const DEFAULT_PAGE_SIZE = 20;
export const MAX_PAGE_SIZE = 100;

/**
 * Query string of GET /webhook-events. Every filter is optional and they combine with AND.
 * Query values arrive as strings; `@Type(() => Number)` converts `limit` before validation.
 */
export class ListWebhookEventsQueryDto {
  @ApiPropertyOptional({
    minimum: 1,
    maximum: MAX_PAGE_SIZE,
    default: DEFAULT_PAGE_SIZE,
    description: 'Page size.',
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(MAX_PAGE_SIZE)
  limit?: number;

  @ApiPropertyOptional({
    description: '`nextCursor` from the previous page. Omit for the first (newest) page.',
  })
  @IsOptional()
  @IsString()
  @Length(1, 64)
  cursor?: string;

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

export class ListWebhookEventsResponseDto {
  @ApiProperty({ type: [WebhookEventSummaryDto], description: 'Newest first.' })
  items!: WebhookEventSummaryDto[];

  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Pass as `cursor` to get the next page; null on the last page.',
  })
  nextCursor!: string | null;
}
