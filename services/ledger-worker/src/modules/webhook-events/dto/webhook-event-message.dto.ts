import type { WebhookEventMessage } from '@payops/common';
import { IsISO8601, IsInt, IsOptional, IsString, Length, Matches, Max, Min } from 'class-validator';

/**
 * A WebhookEventMessage body, validated: messages come from another process, so the
 * consumer checks the shape before touching money. `operation` and `status` are only
 * checked as strings here; whether the event moves money is isMoneyMovingEvent's call.
 */
export class WebhookEventMessageDto implements WebhookEventMessage {
  @IsString()
  @Length(1, 128)
  provider!: string;

  @IsString()
  @Length(1, 128)
  eventId!: string;

  @IsString()
  @Length(1, 128)
  merchantId!: string;

  @IsString()
  @Length(1, 128)
  transactionId!: string;

  @IsString()
  @Length(1, 16)
  operation!: string;

  @IsString()
  @Length(1, 16)
  status!: string;

  /** Minor units; at most 2^53 - 1, above which a JSON number loses precision. */
  @IsInt()
  @Min(0)
  @Max(Number.MAX_SAFE_INTEGER)
  amountMinor!: number;

  /** ISO 4217 code. */
  @Matches(/^[A-Z]{3}$/)
  currency!: string;

  @IsString()
  @Length(1, 128)
  merchantOrderId!: string;

  @IsOptional()
  @IsISO8601({ strict: true })
  occurredAt!: string | null;

  @IsISO8601({ strict: true })
  receivedAt!: string;
}
