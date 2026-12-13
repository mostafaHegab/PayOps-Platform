import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsEnum, IsInt, IsOptional, IsString, Length, Max, Min } from 'class-validator';
import { FailedMessageStatus } from '../enums';
import { FailedMessageSummaryDto } from './common.dto';

export const DEFAULT_PAGE_SIZE = 20;
export const MAX_PAGE_SIZE = 100;

/** Query string of GET /dead-letters. */
export class ListDeadLettersQueryDto {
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

  @ApiPropertyOptional({ enum: FailedMessageStatus, enumName: 'FailedMessageStatus' })
  @IsOptional()
  @IsEnum(FailedMessageStatus)
  status?: FailedMessageStatus;

  @ApiPropertyOptional({ example: 'mockpay:evt_01JF3Z8Q2M7X' })
  @IsOptional()
  @IsString()
  @Length(1, 300)
  messageId?: string;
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
