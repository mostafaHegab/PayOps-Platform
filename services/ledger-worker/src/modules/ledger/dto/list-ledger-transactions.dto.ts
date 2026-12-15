import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { MONEY_MOVING_OPERATIONS, type MoneyMovingOperation } from '@payops/common';
import { Type } from 'class-transformer';
import {
  IsEnum,
  IsIn,
  IsInt,
  IsISO8601,
  IsOptional,
  IsString,
  Length,
  Max,
  Min,
} from 'class-validator';
import { Currency } from '../enums';
import { DEFAULT_PAGE_SIZE, LedgerTransactionSummaryDto, MAX_PAGE_SIZE } from './common.dto';

/** Query string of GET /ledger/transactions. Every filter is optional; they combine with AND. */
export class ListLedgerTransactionsQueryDto {
  @ApiPropertyOptional({ minimum: 1, maximum: MAX_PAGE_SIZE, default: DEFAULT_PAGE_SIZE })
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

export class ListLedgerTransactionsResponseDto {
  @ApiProperty({ type: [LedgerTransactionSummaryDto], description: 'Newest first.' })
  items!: LedgerTransactionSummaryDto[];

  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Pass as `cursor` to get the next page; null on the last page.',
  })
  nextCursor!: string | null;
}
