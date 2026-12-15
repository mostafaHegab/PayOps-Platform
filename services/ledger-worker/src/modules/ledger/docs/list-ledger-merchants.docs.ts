import { applyDecorators } from '@nestjs/common';
import { ApiBadRequestResponse, ApiOkResponse, ApiOperation } from '@nestjs/swagger';
import { ListLedgerMerchantsResponseDto } from '../dto';

export const ApiListLedgerMerchantsDocs = (): MethodDecorator =>
  applyDecorators(
    ApiOperation({
      summary: 'List merchants with their ledger accounts and balances',
      description:
        'By merchant id, cursor-paginated: pass `nextCursor` back as `cursor` (with the same ' +
        'filters) until it is null. The filters apply to the accounts: a merchant is listed ' +
        'when at least one matches, with only its matching accounts. `createdFrom` and ' +
        '`createdTo` filter on when the account was created; balances always include every ' +
        'posting. No authentication yet.',
    }),
    ApiOkResponse({ type: ListLedgerMerchantsResponseDto }),
    ApiBadRequestResponse({ description: 'Invalid filter, limit or cursor.' }),
  );
