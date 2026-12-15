import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsInt, IsOptional, IsString, Length, Max, Min } from 'class-validator';
import { WebhookEventFiltersDto, WebhookEventSummaryDto } from './common.dto';

export const DEFAULT_PAGE_SIZE = 20;
export const MAX_PAGE_SIZE = 100;

/**
 * Query string of GET /webhook-events: the filters plus paging.
 * Query values arrive as strings; `@Type(() => Number)` converts `limit` before validation.
 */
export class ListWebhookEventsQueryDto extends WebhookEventFiltersDto {
  @ApiPropertyOptional({
    minimum: 1,
    maximum: MAX_PAGE_SIZE,
    default: DEFAULT_PAGE_SIZE,
    description: 'Page size.',
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(MAX_PAGE_SIZE)
  limit?: number;

  @ApiPropertyOptional({
    description: '`nextCursor` from the previous page. Omit for the first (newest) page.',
  })
  @IsOptional()
  @IsString()
  @Length(1, 64)
  cursor?: string;
}

export class ListWebhookEventsResponseDto {
  @ApiProperty({ type: [WebhookEventSummaryDto], description: 'Newest first.' })
  items!: WebhookEventSummaryDto[];

  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Pass as `cursor` to get the next page; null on the last page.',
  })
  nextCursor!: string | null;
}
