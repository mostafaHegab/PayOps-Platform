import { ApiExcludeController } from '@nestjs/swagger';

// Scraped by Prometheus, not called by API clients: keep it out of the API docs.
export const ApiMetricsControllerDocs = (): ClassDecorator => ApiExcludeController();
