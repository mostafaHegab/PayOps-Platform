import { ApiProperty } from '@nestjs/swagger';

/** Body of /healthz (liveness). */
export class HealthStatusDto {
  @ApiProperty({ enum: ['ok'], example: 'ok' })
  status!: 'ok';
}
