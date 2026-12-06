import { ApiProperty } from '@nestjs/swagger';

/** Shared by /healthz and /readyz. */
export class HealthStatusDto {
  @ApiProperty({ enum: ['ok'], example: 'ok' })
  status!: 'ok';
}
