import { ApiProperty } from '@nestjs/swagger';
import { WebhookEventSummaryDto } from './common.dto';

/** One stored webhook event, including the provider's unsigned metadata. */
export class WebhookEventDetailDto extends WebhookEventSummaryDto {
  @ApiProperty({
    type: 'object',
    additionalProperties: true,
    nullable: true,
    description: 'Unsigned provider metadata, stored as received.',
    example: { card_brand: 'visa' },
  })
  metadata!: object | null;
}
