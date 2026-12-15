import { Controller, Get, Param, ParseUUIDPipe, Query } from '@nestjs/common';
import {
  ApiGetDailyLedgerTransactionsDocs,
  ApiGetLedgerAccountStatsDocs,
  ApiGetLedgerTransactionDocs,
  ApiGetLedgerTransactionStatsDocs,
  ApiGetMerchantBalancesDocs,
  ApiLedgerControllerDocs,
  ApiListLedgerMerchantsDocs,
  ApiListLedgerTransactionsDocs,
} from './docs';
import {
  DailyLedgerTransactionsDto,
  DailyLedgerTransactionsQueryDto,
  LedgerAccountFiltersDto,
  LedgerAccountStatsDto,
  LedgerTransactionDetailDto,
  LedgerTransactionFiltersDto,
  LedgerTransactionStatsDto,
  ListLedgerMerchantsQueryDto,
  ListLedgerMerchantsResponseDto,
  ListLedgerTransactionsQueryDto,
  ListLedgerTransactionsResponseDto,
  MerchantBalancesDto,
  MerchantBalancesParamsDto,
} from './dto';
import { LedgerQueriesService } from './ledger-queries.service';

// Read endpoints for operations staff, served on the ops host by the Ingress. NO
// AUTHENTICATION YET: anyone who can reach the ops host can read every merchant's ledger.
@ApiLedgerControllerDocs()
@Controller('ledger')
export class LedgerController {
  constructor(private readonly queries: LedgerQueriesService) {}

  @Get('transactions')
  @ApiListLedgerTransactionsDocs()
  list(@Query() query: ListLedgerTransactionsQueryDto): Promise<ListLedgerTransactionsResponseDto> {
    return this.queries.list(query);
  }

  // Before ':id': Nest matches routes in order, and would take "stats" for an id.
  @Get('transactions/stats')
  @ApiGetLedgerTransactionStatsDocs()
  transactionStats(
    @Query() filters: LedgerTransactionFiltersDto,
  ): Promise<LedgerTransactionStatsDto> {
    return this.queries.transactionStats(filters);
  }

  @Get('transactions/stats/daily')
  @ApiGetDailyLedgerTransactionsDocs()
  dailyTransactions(
    @Query() query: DailyLedgerTransactionsQueryDto,
  ): Promise<DailyLedgerTransactionsDto[]> {
    return this.queries.dailyTransactions(query);
  }

  // ParseUUIDPipe: 400 for a malformed id instead of a Postgres uuid error surfacing as 500.
  @Get('transactions/:id')
  @ApiGetLedgerTransactionDocs()
  get(@Param('id', ParseUUIDPipe) id: string): Promise<LedgerTransactionDetailDto> {
    return this.queries.findById(id);
  }

  @Get('accounts/stats')
  @ApiGetLedgerAccountStatsDocs()
  accountStats(@Query() filters: LedgerAccountFiltersDto): Promise<LedgerAccountStatsDto> {
    return this.queries.accountStats(filters);
  }

  @Get('merchants')
  @ApiListLedgerMerchantsDocs()
  listMerchants(
    @Query() query: ListLedgerMerchantsQueryDto,
  ): Promise<ListLedgerMerchantsResponseDto> {
    return this.queries.listMerchants(query);
  }

  @Get('merchants/:merchantId/balances')
  @ApiGetMerchantBalancesDocs()
  balances(@Param() params: MerchantBalancesParamsDto): Promise<MerchantBalancesDto> {
    return this.queries.merchantBalances(params.merchantId);
  }
}
