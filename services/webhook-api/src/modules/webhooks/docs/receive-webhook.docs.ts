import { applyDecorators } from '@nestjs/common';
import { ApiAcceptedResponse, ApiBody, ApiOperation, ApiParam } from '@nestjs/swagger';
import { WebhookAcceptedDto } from '../dto';

// TODO(you): once signature verification exists, document its headers and the 401 response here.
export const ApiReceiveWebhookDocs = (): MethodDecorator =>
  applyDecorators(
    ApiOperation({
      summary: 'Receive a provider webhook',
      description: 'Accepts the event for asynchronous processing. Delivery is at-least-once.',
    }),
    ApiParam({ name: 'provider', description: 'Payment provider identifier', example: 'mockpay' }),
    // Provider payloads differ, so the body is documented as an open JSON object.
    ApiBody({
      schema: { type: 'object', additionalProperties: true, example: { id: 'evt_123' } },
    }),
    ApiAcceptedResponse({ type: WebhookAcceptedDto }),
  );
