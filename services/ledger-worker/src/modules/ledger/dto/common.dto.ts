import { ApiProperty } from '@nestjs/swagger';
import { MONEY_MOVING_OPERATIONS, type MoneyMovingOperation } from '@payops/common';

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
