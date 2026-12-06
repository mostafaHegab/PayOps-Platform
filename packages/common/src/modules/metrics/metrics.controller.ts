import { Controller, Get, Header } from '@nestjs/common';
import { collectDefaultMetrics, register } from '@prometheus-io/client';
import { ApiMetricsControllerDocs, ApiMetricsDocs } from './docs';

// Process-level metrics (CPU, memory, event-loop lag, GC). Registered once per process.
collectDefaultMetrics();

@ApiMetricsControllerDocs()
@Controller('metrics')
export class MetricsController {
  @Get()
  @ApiMetricsDocs()
  @Header('Content-Type', register.contentType)
  metrics(): Promise<string> {
    return register.metrics();
  }
}
