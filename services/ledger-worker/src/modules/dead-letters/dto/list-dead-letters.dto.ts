import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsInt, IsOptional, IsString, Length, Max, Min } from 'class-validator';
import { DeadLetterFiltersDto, FailedMessageSummaryDto } from './common.dto';

export const DEFAULT_PAGE_SIZE = 20;
export const MAX_PAGE_SIZE = 100;

/** Query string of GET /dead-letters: the filters, plus paging. */
export class ListDeadLettersQueryDto extends DeadLetterFiltersDto {
  @ApiPropertyOptional({ minimum: 1, maximum: MAX_PAGE_SIZE, default: DEFAULT_PAGE_SIZE })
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

export class ListDeadLettersResponseDto {
  @ApiProperty({ type: [FailedMessageSummaryDto], description: 'Newest first.' })
  items!: FailedMessageSummaryDto[];

  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Pass as `cursor` to get the next page; null on the last page.',
  })
  nextCursor!: string | null;
}
