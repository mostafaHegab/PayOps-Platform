import { ApiTags } from '@nestjs/swagger';

export const ApiWebhooksControllerDocs = (): ClassDecorator => ApiTags('webhooks');

export const ApiWebhookEventsControllerDocs = (): ClassDecorator => ApiTags('webhook-events');
