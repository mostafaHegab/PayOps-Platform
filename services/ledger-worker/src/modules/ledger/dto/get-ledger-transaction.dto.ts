import { ApiProperty } from '@nestjs/swagger';
import { LedgerAccountType } from '../enums';
import { LedgerTransactionSummaryDto } from './common.dto';

export class LedgerPostingDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ format: 'uuid' })
  accountId!: string;

  @ApiProperty({ enum: LedgerAccountType, enumName: 'LedgerAccountType' })
  accountType!: LedgerAccountType;

  @ApiProperty({
    description: 'Signed minor units: positive = debit, negative = credit.',
    example: 15000,
  })
  amountMinor!: number;

  @ApiProperty({ example: 'USD' })
  currency!: string;
}

export class LedgerTransactionDetailDto extends LedgerTransactionSummaryDto {
  @ApiProperty({
    type: [LedgerPostingDto],
    description: 'Debits first. They sum to zero (enforced by the database).',
  })
  postings!: LedgerPostingDto[];
}
