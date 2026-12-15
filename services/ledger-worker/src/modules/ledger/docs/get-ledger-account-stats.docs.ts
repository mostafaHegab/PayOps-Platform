import { applyDecorators } from '@nestjs/common';
import { ApiBadRequestResponse, ApiOkResponse, ApiOperation } from '@nestjs/swagger';
import { LedgerAccountStatsDto } from '../dto';

export const ApiGetLedgerAccountStatsDocs = (): MethodDecorator =>
  applyDecorators(
    ApiOperation({
      summary: 'Count ledger accounts and sum their balances',
      description:
        'Takes the same filters as the list, so it describes the same accounts. Sums every ' +
        'posting of those accounts per request. No authentication yet.',
    }),
    ApiOkResponse({ type: LedgerAccountStatsDto }),
    ApiBadRequestResponse({ description: 'Invalid filter.' }),
  );
