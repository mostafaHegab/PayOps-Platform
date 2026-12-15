import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsInt, IsOptional, IsString, Length, Max, Min } from 'class-validator';
import { DEFAULT_PAGE_SIZE, LedgerAccountFiltersDto, MAX_PAGE_SIZE } from './common.dto';
import { AccountBalanceDto } from './get-merchant-balances.dto';

/** Query string of GET /ledger/merchants: the filters plus paging. */
export class ListLedgerMerchantsQueryDto extends LedgerAccountFiltersDto {
  @ApiPropertyOptional({ minimum: 1, maximum: MAX_PAGE_SIZE, default: DEFAULT_PAGE_SIZE })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(MAX_PAGE_SIZE)
  limit?: number;

  @ApiPropertyOptional({
    description: '`nextCursor` from the previous page. Omit for the first page.',
  })
  @IsOptional()
  @IsString()
  @Length(1, 64)
  cursor?: string;
}

export class LedgerMerchantDto {
  @ApiProperty({ example: 'mrc_1001' })
  merchantId!: string;

  @ApiProperty({ type: String, format: 'date-time', description: 'Its first matching account.' })
  createdAt!: Date;

  @ApiProperty({
    type: [AccountBalanceDto],
    description: 'The accounts matching the filters, by currency then type.',
  })
  accounts!: AccountBalanceDto[];
}

export class ListLedgerMerchantsResponseDto {
  @ApiProperty({ type: [LedgerMerchantDto], description: 'By merchant id.' })
  items!: LedgerMerchantDto[];

  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Pass as `cursor` to get the next page; null on the last page.',
  })
  nextCursor!: string | null;
}
