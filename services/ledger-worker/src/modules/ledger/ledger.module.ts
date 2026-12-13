import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@payops/common';
import {
  InboxMessageEntity,
  LedgerAccountEntity,
  LedgerPostingEntity,
  LedgerTransactionEntity,
} from './entities';
import { LedgerService } from './ledger.service';

/** The double-entry ledger: accounts, transactions, postings, and the consumer inbox. */
@Module({
  imports: [
    TypeOrmModule.forFeature([
      InboxMessageEntity,
      LedgerAccountEntity,
      LedgerPostingEntity,
      LedgerTransactionEntity,
    ]),
  ],
  providers: [LedgerService],
  exports: [LedgerService],
})
export class LedgerModule {}
