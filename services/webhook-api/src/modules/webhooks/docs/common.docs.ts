import { ApiTags } from '@nestjs/swagger';

export const ApiWebhooksControllerDocs = (): ClassDecorator => ApiTags('webhooks');
