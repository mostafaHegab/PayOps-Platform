import { ApiProperty } from '@nestjs/swagger';

/** Number of events matching the filters, in total and per status. */
export class WebhookEventStatsDto {
  @ApiProperty({ description: 'Sum of the three statuses.', example: 120 })
  total!: number;

  @ApiProperty({ example: 110 })
  succeeded!: number;

  @ApiProperty({ example: 7 })
  failed!: number;

  @ApiProperty({ example: 3 })
  pending!: number;
}
