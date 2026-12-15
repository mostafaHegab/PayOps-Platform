import { applyDecorators } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
} from '@nestjs/swagger';
import { LedgerTransactionDetailDto } from '../dto';

export const ApiGetLedgerTransactionDocs = (): MethodDecorator =>
  applyDecorators(
    ApiOperation({
      summary: 'Get one ledger transaction with its postings',
      description: 'No authentication yet.',
    }),
    ApiParam({ name: 'id', format: 'uuid' }),
    ApiOkResponse({ type: LedgerTransactionDetailDto }),
    ApiBadRequestResponse({ description: '`id` is not a UUID.' }),
    ApiNotFoundResponse({ description: 'No ledger transaction with this id.' }),
  );
