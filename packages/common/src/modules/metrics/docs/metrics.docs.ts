import { applyDecorators } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiProduces } from '@nestjs/swagger';

// A trimmed sample of what the endpoint returns, so readers know the format without scraping.
const EXAMPLE = [
  '# HELP process_cpu_user_seconds_total Total user CPU time spent in seconds.',
  '# TYPE process_cpu_user_seconds_total counter',
  'process_cpu_user_seconds_total 0.84',
  '# HELP nodejs_eventloop_lag_seconds Lag of event loop in seconds.',
  '# TYPE nodejs_eventloop_lag_seconds gauge',
  'nodejs_eventloop_lag_seconds 0.0021',
  '# HELP nodejs_heap_size_used_bytes Process heap size used from Node.js in bytes.',
  '# TYPE nodejs_heap_size_used_bytes gauge',
  'nodejs_heap_size_used_bytes 41234567',
].join('\n');

export const ApiMetricsDocs = (): MethodDecorator =>
  applyDecorators(
    ApiOperation({
      summary: 'Prometheus metrics',
      description:
        'Scraped by Prometheus, not meant for API clients. Returns the Prometheus text ' +
        'exposition format: process and Node.js runtime metrics (CPU, memory, event-loop ' +
        'lag, GC). Service-level metrics (request rates, latencies) will be added here.',
    }),
    ApiProduces('text/plain'),
    ApiOkResponse({
      description: 'Metrics in Prometheus text exposition format (version 0.0.4).',
      content: { 'text/plain': { schema: { type: 'string', example: EXAMPLE } } },
    }),
  );
