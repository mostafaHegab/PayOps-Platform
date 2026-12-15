import { applyDecorators } from '@nestjs/common';
import { ApiBadRequestResponse, ApiOkResponse, ApiOperation } from '@nestjs/swagger';
import { LedgerTransactionStatsDto } from '../dto';

export const ApiGetLedgerTransactionStatsDocs = (): MethodDecorator =>
  applyDecorators(
    ApiOperation({
      summary: 'Count ledger transactions and sum their amounts',
      description:
        'Takes the same filters as the list, so it describes the same transactions. Reads every ' +
        'matching transaction per request. No authentication yet.',
    }),
    ApiOkResponse({ type: LedgerTransactionStatsDto }),
    ApiBadRequestResponse({ description: 'Invalid filter.' }),
  );
