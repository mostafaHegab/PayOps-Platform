import { ApiTags } from '@nestjs/swagger';

export const ApiMetricsControllerDocs = (): ClassDecorator => ApiTags('metrics');
