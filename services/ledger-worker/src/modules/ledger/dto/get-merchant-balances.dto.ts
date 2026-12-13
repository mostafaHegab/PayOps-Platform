import { ApiProperty } from '@nestjs/swagger';
import { IsString, Length } from 'class-validator';
import { LedgerAccountType } from '../enums';

export class MerchantBalancesParamsDto {
  @ApiProperty({ example: 'mrc_1001' })
  @IsString()
  @Length(1, 128)
  merchantId!: string;
}

export class AccountBalanceDto {
  @ApiProperty({ format: 'uuid' })
  accountId!: string;

  @ApiProperty({ enum: LedgerAccountType, enumName: 'LedgerAccountType' })
  type!: LedgerAccountType;

  @ApiProperty({ example: 'USD' })
  currency!: string;

  @ApiProperty({
    description:
      'Sum of the postings, signed minor units: positive = net debit, negative = net credit. ' +
      'provider_clearing is normally positive (the provider owes us); merchant_payable is ' +
      'normally negative (we owe the merchant).',
    example: -15000,
  })
  balanceMinor!: number;

  @ApiProperty({ example: 3 })
  postingCount!: number;
}

export class MerchantBalancesDto {
  @ApiProperty({ example: 'mrc_1001' })
  merchantId!: string;

  @ApiProperty({
    type: [AccountBalanceDto],
    description: 'One per account, by currency then type. Empty for a merchant with no entries.',
  })
  accounts!: AccountBalanceDto[];
}
