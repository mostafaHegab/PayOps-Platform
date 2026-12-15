import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { MONEY_MOVING_OPERATIONS, type MoneyMovingOperation } from '@payops/common';
import { IsEnum, IsIn, IsISO8601, IsOptional, IsString, Length } from 'class-validator';
import { Currency, LedgerAccountType } from '../enums';

/** Page size of the lists (`limit`). */
export const DEFAULT_PAGE_SIZE = 20;
export const MAX_PAGE_SIZE = 100;

/** A ledger transaction without its postings: one row of the list, and the base of the detail. */
export class LedgerTransactionSummaryDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ example: 'mrc_1001' })
  merchantId!: string;

  @ApiProperty({ example: 'mockpay' })
  provider!: string;

  @ApiProperty({ description: "The webhook's event id.", example: 'evt_01JF3Z8Q2M7X' })
  eventId!: string;

  @ApiProperty({
    description: "The provider's payment reference (the webhook's transaction_id).",
    example: 'txn_8842100391',
  })
  providerTransactionId!: string;

  @ApiProperty({ enum: MONEY_MOVING_OPERATIONS })
  operation!: MoneyMovingOperation;

  @ApiProperty({ description: 'The event amount: positive, minor units.', example: 15000 })
  amountMinor!: number;

  @ApiProperty({ example: 'USD' })
  currency!: string;

  @ApiProperty({
    type: String,
    format: 'date-time',
    nullable: true,
    description: 'When the provider says it happened (unsigned; informational).',
  })
  occurredAt!: Date | null;

  @ApiProperty({ type: String, format: 'date-time', description: 'When it was recorded.' })
  createdAt!: Date;
}

/** Filters of the merchant list and of the account statistics. All optional; they combine with AND. */
export class LedgerAccountFiltersDto {
  @ApiPropertyOptional({ example: 'mrc_1001' })
  @IsOptional()
  @IsString()
  @Length(1, 128)
  merchantId?: string;

  @ApiPropertyOptional({ enum: LedgerAccountType, enumName: 'LedgerAccountType' })
  @IsOptional()
  @IsEnum(LedgerAccountType)
  type?: LedgerAccountType;

  @ApiPropertyOptional({ enum: Currency, enumName: 'Currency' })
  @IsOptional()
  @IsEnum(Currency)
  currency?: Currency;

  @ApiPropertyOptional({
    format: 'date-time',
    description: 'Account created at or after this time (inclusive).',
  })
  @IsOptional()
  @IsISO8601({ strict: true })
  createdFrom?: string;

  @ApiPropertyOptional({
    format: 'date-time',
    description: 'Account created before this time (exclusive).',
  })
  @IsOptional()
  @IsISO8601({ strict: true })
  createdTo?: string;
}

/**
 * Filters of the transaction list and its statistics. Every one is optional; they combine
 * with AND.
 */
export class LedgerTransactionFiltersDto {
  @ApiPropertyOptional({ example: 'mrc_1001' })
  @IsOptional()
  @IsString()
  @Length(1, 128)
  merchantId?: string;

  @ApiPropertyOptional({ example: 'mockpay' })
  @IsOptional()
  @IsString()
  @Length(1, 128)
  provider?: string;

  @ApiPropertyOptional({ example: 'evt_01JF3Z8Q2M7X' })
  @IsOptional()
  @IsString()
  @Length(1, 128)
  eventId?: string;

  @ApiPropertyOptional({ example: 'txn_8842100391' })
  @IsOptional()
  @IsString()
  @Length(1, 128)
  providerTransactionId?: string;

  @ApiPropertyOptional({ enum: MONEY_MOVING_OPERATIONS })
  @IsOptional()
  @IsIn(MONEY_MOVING_OPERATIONS)
  operation?: MoneyMovingOperation;

  @ApiPropertyOptional({ enum: Currency, enumName: 'Currency' })
  @IsOptional()
  @IsEnum(Currency)
  currency?: Currency;

  @ApiPropertyOptional({
    format: 'date-time',
    description: 'Recorded at or after this time (inclusive).',
  })
  @IsOptional()
  @IsISO8601({ strict: true })
  createdFrom?: string;

  @ApiPropertyOptional({
    format: 'date-time',
    description: 'Recorded before this time (exclusive).',
  })
  @IsOptional()
  @IsISO8601({ strict: true })
  createdTo?: string;
}
