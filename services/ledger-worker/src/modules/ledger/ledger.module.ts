import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@payops/common';
import {
  InboxMessageEntity,
  LedgerAccountEntity,
  LedgerPostingEntity,
  LedgerTransactionEntity,
} from './entities';
import { LedgerQueriesService } from './ledger-queries.service';
import { LedgerController } from './ledger.controller';
import { LedgerService } from './ledger.service';

/**
 * The double-entry ledger: accounts, transactions, postings, and the consumer inbox.
 * LedgerService records events; LedgerQueriesService and LedgerController serve ops staff.
 */
@Module({
  imports: [
    TypeOrmModule.forFeature([
      InboxMessageEntity,
      LedgerAccountEntity,
      LedgerPostingEntity,
      LedgerTransactionEntity,
    ]),
  ],
  controllers: [LedgerController],
  providers: [LedgerService, LedgerQueriesService],
  exports: [LedgerService],
})
export class LedgerModule {}
