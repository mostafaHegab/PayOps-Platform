import { applyDecorators } from '@nestjs/common';
import {
  ApiAcceptedResponse,
  ApiBadRequestResponse,
  ApiBody,
  ApiHeader,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiServiceUnavailableResponse,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { ReceiveWebhookDto, ReceiveWebhookResponseDto } from '../dto';
import { WebhookReceiptStatus } from '../enums';

export const ApiReceiveWebhookDocs = (): MethodDecorator =>
  applyDecorators(
    ApiOperation({
      summary: 'Receive a provider webhook',
      description:
        'Accepts a signed payment event for asynchronous processing. Delivery is at-least-once; ' +
        'retries reuse `event_id`. Signature scheme: `docs/adr/0001-webhook-signature-scheme.md`.',
    }),
    ApiParam({ name: 'provider', description: 'Payment provider identifier', example: 'mockpay' }),
    ApiHeader({
      name: 'X-Payment-Signature',
      required: true,
      description:
        'Hex HMAC-SHA256 of "merchant_id:transaction_id:operation:status:amount_minor:currency:' +
        'merchant_order_id:event_id". Signed values may not contain ":".',
      example: 'a7132561eec7df82efd1ee8c92512a2ad103d7ce47f7fe04b463a2161d8cf9ae',
    }),
    ApiBody({ type: ReceiveWebhookDto }),
    ApiOkResponse({
      type: ReceiveWebhookResponseDto,
      example: { status: WebhookReceiptStatus.Duplicate },
      description:
        'Event already processed (duplicate event_id for this provider). Not re-published.',
    }),
    ApiAcceptedResponse({
      type: ReceiveWebhookResponseDto,
      example: { status: WebhookReceiptStatus.Accepted },
      description: 'New event: stored and published.',
    }),
    ApiBadRequestResponse({ description: 'Signature valid, but the body failed validation.' }),
    ApiUnauthorizedResponse({
      description: 'Missing, malformed or wrong signature (the same response for every case).',
    }),
    ApiServiceUnavailableResponse({
      description: 'Processing exceeded the server time limit (HANDLER_TIMEOUT_MS). Retry later.',
    }),
  );
