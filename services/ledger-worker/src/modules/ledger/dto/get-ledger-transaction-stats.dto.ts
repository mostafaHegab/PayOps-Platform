import { ApiProperty } from '@nestjs/swagger';
import { MONEY_MOVING_OPERATIONS, type MoneyMovingOperation } from '@payops/common';

/** The matching transactions of one operation in one currency. */
export class OperationTotalDto {
  @ApiProperty({ enum: MONEY_MOVING_OPERATIONS })
  operation!: MoneyMovingOperation;

  @ApiProperty({ example: 'USD' })
  currency!: string;

  @ApiProperty({ description: 'Number of transactions.', example: 12 })
  transactions!: number;

  @ApiProperty({
    description: 'Sum of their amounts in minor units. Always positive, for refunds too.',
    example: 180000,
  })
  amountMinor!: number;
}

export class LedgerTransactionStatsDto {
  @ApiProperty({ description: 'Transactions matching the filters.', example: 40 })
  transactions!: number;

  @ApiProperty({
    type: [OperationTotalDto],
    description: 'By currency then operation. Never added up across currencies.',
  })
  totals!: OperationTotalDto[];
}
