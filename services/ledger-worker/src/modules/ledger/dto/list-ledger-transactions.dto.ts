import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsInt, IsOptional, IsString, Length, Max, Min } from 'class-validator';
import {
  DEFAULT_PAGE_SIZE,
  LedgerTransactionFiltersDto,
  LedgerTransactionSummaryDto,
  MAX_PAGE_SIZE,
} from './common.dto';

/** Query string of GET /ledger/transactions: the filters, plus paging. */
export class ListLedgerTransactionsQueryDto extends LedgerTransactionFiltersDto {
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
