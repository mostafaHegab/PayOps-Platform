import { ApiProperty } from '@nestjs/swagger';
import { LedgerAccountType } from '../enums';

/** The net balance of all matching accounts of one type in one currency. */
export class AccountTypeTotalDto {
  @ApiProperty({ enum: LedgerAccountType, enumName: 'LedgerAccountType' })
  type!: LedgerAccountType;

  @ApiProperty({ example: 'USD' })
  currency!: string;

  @ApiProperty({
    description: 'Sum of the postings, signed minor units: positive = debit, negative = credit.',
    example: -15000,
  })
  balanceMinor!: number;
}

export class LedgerAccountStatsDto {
  @ApiProperty({ description: 'Accounts matching the filters.', example: 40 })
  accounts!: number;

  @ApiProperty({ description: 'Different merchants those accounts belong to.', example: 18 })
  merchants!: number;

  @ApiProperty({
    type: [AccountTypeTotalDto],
    description: 'By currency then type. Never added up across currencies.',
  })
  totals!: AccountTypeTotalDto[];
}
