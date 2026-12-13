import { applyDecorators } from '@nestjs/common';
import { ApiBadRequestResponse, ApiOkResponse, ApiOperation } from '@nestjs/swagger';
import { ListLedgerTransactionsResponseDto } from '../dto';

export const ApiListLedgerTransactionsDocs = (): MethodDecorator =>
  applyDecorators(
    ApiOperation({
      summary: 'List ledger transactions',
      description:
        'Newest first, cursor-paginated: pass `nextCursor` back as `cursor` (with the same ' +
        'filters) until it is null. No authentication yet.',
    }),
    ApiOkResponse({ type: ListLedgerTransactionsResponseDto }),
    ApiBadRequestResponse({ description: 'Invalid filter, limit or cursor.' }),
  );
