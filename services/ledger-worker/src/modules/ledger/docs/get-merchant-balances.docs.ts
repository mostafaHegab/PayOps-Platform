import { applyDecorators } from '@nestjs/common';
import { ApiBadRequestResponse, ApiOkResponse, ApiOperation } from '@nestjs/swagger';
import { MerchantBalancesDto } from '../dto';

export const ApiGetMerchantBalancesDocs = (): MethodDecorator =>
  applyDecorators(
    ApiOperation({
      summary: "A merchant's account balances",
      description:
        'Each balance is the sum of the account postings, computed on every request (nothing ' +
        'stores a balance). No authentication yet.',
    }),
    ApiOkResponse({ type: MerchantBalancesDto }),
    ApiBadRequestResponse({ description: '`merchantId` is longer than 128 characters.' }),
  );
