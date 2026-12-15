import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsEnum,
  IsIn,
  IsInt,
  IsISO8601,
  IsObject,
  IsOptional,
  IsString,
  Length,
  Matches,
  Max,
  Min,
} from 'class-validator';
import { WebhookOperation, WebhookStatus } from '../enums';
import { SUPPORTED_CURRENCIES } from './receive-webhook.dto';

/**
 * Body of POST /webhook-events: an event the provider never delivered, entered by
 * operations staff from the provider's dashboard. The same fields and rules as a provider
 * webhook plus `provider` (which a webhook takes from the URL), but our own API, so the
 * JSON keys are camelCase. No signature: it doesn't come from the provider.
 */
export class CreateWebhookEventDto {
  @ApiProperty({
    description:
      "Provider identifier, as in POST /webhooks/:provider. Letters, digits, '_' and '-' only: " +
      'it becomes a routing-key segment, where `.`, `*` and `#` have meanings.',
    example: 'mockpay',
  })
  @IsString()
  @Length(1, 128)
  @Matches(/^[A-Za-z0-9_-]+$/)
  provider!: string;

  @ApiProperty({
    description: "The provider's event id. Must not already be stored for this provider.",
    example: 'evt_01JF3Z8Q2M7X',
  })
  @IsString()
  @Length(1, 128)
  eventId!: string;

  @ApiProperty({ example: 'mrc_1001' })
  @IsString()
  @Length(1, 128)
  merchantId!: string;

  @ApiProperty({ description: "Provider's transaction reference.", example: 'txn_8842100391' })
  @IsString()
  @Length(1, 128)
  transactionId!: string;

  @ApiProperty({ enum: WebhookOperation, enumName: 'WebhookOperation' })
  @IsEnum(WebhookOperation)
  operation!: WebhookOperation;

  @ApiProperty({ enum: WebhookStatus, enumName: 'WebhookStatus' })
  @IsEnum(WebhookStatus)
  status!: WebhookStatus;

  @ApiProperty({ description: 'Minor units of `currency` (cents for USD).', example: 15000 })
  @IsInt()
  @Min(0)
  @Max(Number.MAX_SAFE_INTEGER)
  amountMinor!: number;

  @ApiProperty({ enum: SUPPORTED_CURRENCIES, example: 'USD' })
  @IsIn(SUPPORTED_CURRENCIES)
  currency!: (typeof SUPPORTED_CURRENCIES)[number];

  @ApiProperty({ example: 'ORD-2026-000123' })
  @IsString()
  @Length(1, 128)
  merchantOrderId!: string;

  @ApiPropertyOptional({
    format: 'date-time',
    description: 'When the status change happened at the provider.',
    example: '2026-12-05T10:15:30Z',
  })
  @IsOptional()
  @IsISO8601({ strict: true })
  occurredAt?: string;

  @ApiPropertyOptional({
    type: 'object',
    additionalProperties: true,
    description: 'Anything else worth keeping, e.g. a ticket reference.',
    example: { ticket: 'OPS-1234' },
  })
  @IsOptional()
  @IsObject()
  metadata?: Record<string, unknown>;
}

export class CreateWebhookEventResponseDto {
  @ApiProperty({ format: 'uuid', description: 'The stored event.' })
  id!: string;

  @ApiProperty({
    description: 'Whether it was published for the ledger (only events that move money are).',
  })
  published!: boolean;
}
