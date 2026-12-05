import { Controller, Get, Header } from '@nestjs/common';
import { collectDefaultMetrics, register } from '@prometheus-io/client';
import { ApiMetricsControllerDocs } from './docs';

// Process-level metrics (CPU, memory, event-loop lag, GC). Registered once per process.
collectDefaultMetrics();

@ApiMetricsControllerDocs()
@Controller('metrics')
export class MetricsController {
  @Get()
  @Header('Content-Type', register.contentType)
  metrics(): Promise<string> {
    return register.metrics();
  }
}
