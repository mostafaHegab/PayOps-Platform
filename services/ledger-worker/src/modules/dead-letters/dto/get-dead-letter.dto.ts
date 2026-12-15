import { ApiProperty } from '@nestjs/swagger';
import { FailedMessageSummaryDto } from './common.dto';

export class FailedMessageDetailDto extends FailedMessageSummaryDto {
  @ApiProperty({
    type: 'object',
    additionalProperties: true,
    description: 'AMQP headers as delivered to the DLQ (x-death included).',
  })
  headers!: object;

  @ApiProperty({ description: 'The body as delivered: UTF-8 text, JSON or not.' })
  body!: string;
}
