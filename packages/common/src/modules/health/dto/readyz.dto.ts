import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { DependencyStatus, ReadinessStatus } from '../enums';

/** One entry per dependency the service registered; absent ones aren't checked. */
export class ReadyzChecksDto {
  @ApiPropertyOptional({ enum: DependencyStatus, enumName: 'DependencyStatus', example: 'up' })
  postgres?: DependencyStatus;

  @ApiPropertyOptional({ enum: DependencyStatus, enumName: 'DependencyStatus', example: 'up' })
  redis?: DependencyStatus;

  @ApiPropertyOptional({ enum: DependencyStatus, enumName: 'DependencyStatus', example: 'up' })
  rabbitmq?: DependencyStatus;
}

/** Body of /readyz, for both 200 (ok) and 503 (unavailable). */
export class ReadyzResponseDto {
  @ApiProperty({ enum: ReadinessStatus, enumName: 'ReadinessStatus', example: 'ok' })
  status!: ReadinessStatus;

  @ApiProperty({ type: ReadyzChecksDto })
  checks!: ReadyzChecksDto;
}
