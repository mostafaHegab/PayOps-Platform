import { ApiProperty } from '@nestjs/swagger';
import { FailedMessageStatus } from '../enums';

export class RequeueDeadLetterResponseDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ enum: FailedMessageStatus, enumName: 'FailedMessageStatus', example: 'requeued' })
  status!: FailedMessageStatus;

  @ApiProperty({ description: 'The queue it was sent back to.' })
  queue!: string;
}
