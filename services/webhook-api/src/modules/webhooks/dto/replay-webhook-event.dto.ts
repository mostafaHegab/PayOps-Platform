import { ApiProperty } from '@nestjs/swagger';

export class ReplayWebhookEventResponseDto {
  @ApiProperty({
    description:
      'Message id of the published copy: the same as the original (`<provider>:<event_id>`), ' +
      'so a consumer that already processed the event skips it.',
    example: 'mockpay:evt_01JF3Z8Q2M7X',
  })
  messageId!: string;
}
