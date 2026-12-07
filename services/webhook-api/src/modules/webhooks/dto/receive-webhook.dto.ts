import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Expose } from 'class-transformer';
import {
  IsEnum,
  IsIn,
  IsInt,
  IsISO8601,
  IsObject,
  IsOptional,
  IsString,
  Length,
  Max,
  Min,
} from 'class-validator';
import { WebhookOperation, WebhookReceiptStatus, WebhookStatus } from '../enums';

/** The system only handles USD today (ADR 0001). */
export const SUPPORTED_CURRENCIES = ['USD'] as const;

/**
 * Body of a provider webhook (docs/adr/0001-webhook-signature-scheme.md).
 *
 * The first eight fields are covered by the signature; WebhookSignatureGuard has already
 * checked they're present, unsigned-safe and authentic. This DTO adds the business rules
 * (allowed values) on top.
 *
 * Property names are camelCase; the JSON keys are snake_case (the wire contract in ADR 0001).
 * `@Expose({ name })` maps each JSON key to its property when ValidationPipe (transform: true)
 * builds the DTO, and `@ApiProperty({ name })` documents the JSON key in Swagger.
 *
 * `occurred_at` and `metadata` are NOT signed: informational only, never used for money or
 * state. Unknown top-level fields are stripped, not rejected (whitelist without
 * forbidNonWhitelisted), so a provider adding a field doesn't make us reject payments.
 */
export class ReceiveWebhookDto {
  @ApiProperty({
    name: 'merchant_id',
    description: 'Signed.',
    example: 'mrc_1001',
  })
  @IsString()
  @Length(1, 128)
  @Expose({ name: 'merchant_id' })
  merchantId!: string;

  @ApiProperty({
    name: 'transaction_id',
    description: "Signed. Provider's transaction reference.",
    example: 'txn_8842100391',
  })
  @IsString()
  @Length(1, 128)
  @Expose({ name: 'transaction_id' })
  transactionId!: string;

  @ApiProperty({
    description: 'Signed.',
    enum: WebhookOperation,
    example: WebhookOperation.Purchase,
  })
  @IsEnum(WebhookOperation)
  operation!: WebhookOperation;

  @ApiProperty({ description: 'Signed.', enum: WebhookStatus, example: WebhookStatus.Succeeded })
  @IsEnum(WebhookStatus)
  status!: WebhookStatus;

  @ApiProperty({
    name: 'amount_minor',
    description: 'Signed. Amount in minor units of `currency` (cents for USD). Never a decimal.',
    example: 15000,
  })
  @IsInt()
  @Min(0)
  // JSON numbers are doubles; above 2^53 - 1 they silently lose precision, which for money
  // means a wrong amount. The guard already rejects these; kept here so the DTO is correct
  // on its own.
  @Max(Number.MAX_SAFE_INTEGER)
  @Expose({ name: 'amount_minor' })
  amountMinor!: number;

  @ApiProperty({
    description: 'Signed. Only USD is supported.',
    enum: SUPPORTED_CURRENCIES,
    example: 'USD',
  })
  @IsIn(SUPPORTED_CURRENCIES)
  currency!: (typeof SUPPORTED_CURRENCIES)[number];

  @ApiProperty({
    name: 'merchant_order_id',
    description: "Signed. The merchant's own order reference.",
    example: 'ORD-2026-000123',
  })
  @IsString()
  @Length(1, 128)
  @Expose({ name: 'merchant_order_id' })
  merchantOrderId!: string;

  @ApiProperty({
    name: 'event_id',
    description: 'Signed. Unique per event; retries reuse it. Deduplication key.',
    example: 'evt_01JF3Z8Q2M7X',
  })
  @IsString()
  @Length(1, 128)
  @Expose({ name: 'event_id' })
  eventId!: string;

  @ApiPropertyOptional({
    name: 'occurred_at',
    description: 'NOT signed, informational only. When the status change happened (ISO 8601).',
    example: '2026-12-05T10:15:30Z',
  })
  @IsOptional()
  @IsISO8601({ strict: true })
  @Expose({ name: 'occurred_at' })
  occurredAt?: string;

  @ApiPropertyOptional({
    description: 'NOT signed, informational only. Anything else the provider sends.',
    type: 'object',
    additionalProperties: true,
    example: { card_brand: 'visa' },
  })
  @IsOptional()
  @IsObject()
  metadata?: Record<string, unknown>;
}

export class ReceiveWebhookResponseDto {
  @ApiProperty({
    enum: WebhookReceiptStatus,
    enumName: 'WebhookReceiptStatus',
    example: WebhookReceiptStatus.Accepted,
  })
  status!: WebhookReceiptStatus;
}
