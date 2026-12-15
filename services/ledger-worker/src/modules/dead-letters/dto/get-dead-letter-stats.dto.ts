import { ApiProperty } from '@nestjs/swagger';

export class DeadLetterStatsDto {
  @ApiProperty({ description: 'Dead letters matching the filters.', example: 12 })
  total!: number;

  @ApiProperty({ description: 'Waiting for operations staff.', example: 3 })
  pending!: number;

  @ApiProperty({ description: 'Sent back to their queue.', example: 9 })
  requeued!: number;
}
