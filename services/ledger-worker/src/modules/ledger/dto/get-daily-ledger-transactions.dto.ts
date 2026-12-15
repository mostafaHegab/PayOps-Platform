import { ApiProperty } from '@nestjs/swagger';
import { IsTimeZone, Matches } from 'class-validator';
import { LedgerTransactionFiltersDto } from './common.dto';

/** The filters of the list, plus the time zone that decides where a day starts. */
export class DailyLedgerTransactionsQueryDto extends LedgerTransactionFiltersDto {
  @ApiProperty({ description: 'IANA name; days start at its midnight.', example: 'Africa/Cairo' })
  @IsTimeZone()
  // Names only: PostgreSQL reads an offset such as +02:00 with the opposite sign.
  @Matches(/^[A-Za-z]/, { message: 'timeZone must be a name, not an offset' })
  timeZone!: string;
}

export class DailyLedgerTransactionsDto {
  @ApiProperty({ format: 'date', example: '2026-12-10' })
  day!: string;

  @ApiProperty({ description: 'Transactions recorded on that day, at least 1.', example: 42 })
  count!: number;
}
