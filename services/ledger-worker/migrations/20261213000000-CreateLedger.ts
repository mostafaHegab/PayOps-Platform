import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Creates the double-entry ledger and the consumer inbox.
 *
 * - ledger_accounts: one per (merchant, type, currency). No balance column: balances are
 *   SUM(amount_minor) over postings (CLAUDE.md: balances are derived).
 * - ledger_transactions: one per money-moving event, unique on (provider, event_id).
 * - ledger_postings: signed amounts (positive = debit, negative = credit, never zero).
 * - inbox_messages: (consumer, message_id) of every processed message, written in the same
 *   transaction as its effects; never purged.
 *
 * The rules that make it a ledger are enforced by Postgres, not only by the code, so no
 * writer (a bug, a manual fix, a future service) can break them:
 * - Balanced: a deferred constraint trigger checks at COMMIT that each transaction's
 *   postings sum to zero in a single currency and that it has at least two. Deferred, so a
 *   transaction can insert its lines one at a time; the check sees all of them.
 * - Append-only: triggers reject UPDATE, DELETE and TRUNCATE on transactions, postings and
 *   the inbox. Corrections are new, reversing transactions. (The table owner can still
 *   disable a trigger; in production the app role shouldn't own the tables.)
 */
export class CreateLedger20261213000000 implements MigrationInterface {
  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE ledger_accounts (
        id          UUID         PRIMARY KEY DEFAULT gen_random_uuid(),
        merchant_id VARCHAR(128) NOT NULL,
        type        VARCHAR(32)  NOT NULL
          CONSTRAINT chk_ledger_accounts_type
            CHECK (type IN ('provider_clearing','merchant_payable')),
        currency    CHAR(3)      NOT NULL,
        created_at  TIMESTAMPTZ  NOT NULL DEFAULT NOW(),

        CONSTRAINT uq_ledger_accounts_merchant_type_currency UNIQUE (merchant_id, type, currency)
      );

      CREATE TABLE ledger_transactions (
        id                      UUID         PRIMARY KEY DEFAULT gen_random_uuid(),
        merchant_id             VARCHAR(128) NOT NULL,
        provider                VARCHAR(128) NOT NULL,
        event_id                VARCHAR(128) NOT NULL,
        provider_transaction_id VARCHAR(128) NOT NULL,
        operation               VARCHAR(16)  NOT NULL
          CONSTRAINT chk_ledger_transactions_operation
            CHECK (operation IN ('purchase','capture','refund','chargeback')),
        amount_minor            BIGINT       NOT NULL
          CONSTRAINT chk_ledger_transactions_amount_minor CHECK (amount_minor > 0),
        currency                CHAR(3)      NOT NULL,
        occurred_at             TIMESTAMPTZ,
        created_at              TIMESTAMPTZ  NOT NULL DEFAULT NOW(),

        CONSTRAINT uq_ledger_transactions_provider_event UNIQUE (provider, event_id)
      );
      CREATE INDEX idx_ledger_transactions_merchant_payment
        ON ledger_transactions (merchant_id, provider_transaction_id);

      CREATE TABLE ledger_postings (
        id                    UUID         PRIMARY KEY DEFAULT gen_random_uuid(),
        ledger_transaction_id UUID         NOT NULL
          CONSTRAINT fk_ledger_postings_ledger_transaction REFERENCES ledger_transactions (id),
        account_id            UUID         NOT NULL
          CONSTRAINT fk_ledger_postings_account REFERENCES ledger_accounts (id),
        merchant_id           VARCHAR(128) NOT NULL,
        amount_minor          BIGINT       NOT NULL
          CONSTRAINT chk_ledger_postings_amount_minor CHECK (amount_minor <> 0),
        currency              CHAR(3)      NOT NULL,
        created_at            TIMESTAMPTZ  NOT NULL DEFAULT NOW()
      );
      CREATE INDEX idx_ledger_postings_ledger_transaction ON ledger_postings (ledger_transaction_id);
      CREATE INDEX idx_ledger_postings_account ON ledger_postings (account_id);

      CREATE TABLE inbox_messages (
        consumer     VARCHAR(100) NOT NULL,
        message_id   VARCHAR(300) NOT NULL,
        processed_at TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
        PRIMARY KEY (consumer, message_id)
      );

      -- Raises unless the transaction's postings sum to zero, in one currency, with at least
      -- two lines. Called at COMMIT by the deferred triggers below.
      CREATE FUNCTION ledger_assert_balanced(txn_id UUID) RETURNS VOID
      LANGUAGE plpgsql AS $$
      DECLARE
        line_count     BIGINT;
        currency_count BIGINT;
        total          NUMERIC;
      BEGIN
        SELECT COUNT(*), COUNT(DISTINCT currency), COALESCE(SUM(amount_minor), 0)
          INTO line_count, currency_count, total
          FROM ledger_postings
         WHERE ledger_transaction_id = txn_id;
        IF line_count < 2 OR currency_count <> 1 OR total <> 0 THEN
          RAISE EXCEPTION 'ledger transaction % is not balanced', txn_id
            USING ERRCODE = 'check_violation';
        END IF;
      END $$;

      CREATE FUNCTION ledger_postings_balanced() RETURNS TRIGGER
      LANGUAGE plpgsql AS $$
      BEGIN
        PERFORM ledger_assert_balanced(NEW.ledger_transaction_id);
        RETURN NULL;
      END $$;

      CREATE FUNCTION ledger_transactions_balanced() RETURNS TRIGGER
      LANGUAGE plpgsql AS $$
      BEGIN
        PERFORM ledger_assert_balanced(NEW.id);
        RETURN NULL;
      END $$;

      -- On postings: every inserted line. On transactions: catches one with no postings.
      CREATE CONSTRAINT TRIGGER trg_ledger_postings_balanced
        AFTER INSERT ON ledger_postings
        DEFERRABLE INITIALLY DEFERRED
        FOR EACH ROW EXECUTE FUNCTION ledger_postings_balanced();
      CREATE CONSTRAINT TRIGGER trg_ledger_transactions_balanced
        AFTER INSERT ON ledger_transactions
        DEFERRABLE INITIALLY DEFERRED
        FOR EACH ROW EXECUTE FUNCTION ledger_transactions_balanced();

      CREATE FUNCTION ledger_reject_change() RETURNS TRIGGER
      LANGUAGE plpgsql AS $$
      BEGIN
        RAISE EXCEPTION '% is append-only: % is not allowed', TG_TABLE_NAME, TG_OP
          USING ERRCODE = 'insufficient_privilege';
      END $$;

      CREATE TRIGGER trg_ledger_transactions_append_only
        BEFORE UPDATE OR DELETE ON ledger_transactions
        FOR EACH ROW EXECUTE FUNCTION ledger_reject_change();
      CREATE TRIGGER trg_ledger_transactions_no_truncate
        BEFORE TRUNCATE ON ledger_transactions
        FOR EACH STATEMENT EXECUTE FUNCTION ledger_reject_change();
      CREATE TRIGGER trg_ledger_postings_append_only
        BEFORE UPDATE OR DELETE ON ledger_postings
        FOR EACH ROW EXECUTE FUNCTION ledger_reject_change();
      CREATE TRIGGER trg_ledger_postings_no_truncate
        BEFORE TRUNCATE ON ledger_postings
        FOR EACH STATEMENT EXECUTE FUNCTION ledger_reject_change();
      CREATE TRIGGER trg_inbox_messages_append_only
        BEFORE UPDATE OR DELETE ON inbox_messages
        FOR EACH ROW EXECUTE FUNCTION ledger_reject_change();
      CREATE TRIGGER trg_inbox_messages_no_truncate
        BEFORE TRUNCATE ON inbox_messages
        FOR EACH STATEMENT EXECUTE FUNCTION ledger_reject_change();
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    // DROP TABLE is not blocked by the row and TRUNCATE triggers; it drops them with the table.
    await queryRunner.query(`
      DROP TABLE IF EXISTS ledger_postings;
      DROP TABLE IF EXISTS ledger_transactions;
      DROP TABLE IF EXISTS ledger_accounts;
      DROP TABLE IF EXISTS inbox_messages;
      DROP FUNCTION IF EXISTS ledger_reject_change();
      DROP FUNCTION IF EXISTS ledger_transactions_balanced();
      DROP FUNCTION IF EXISTS ledger_postings_balanced();
      DROP FUNCTION IF EXISTS ledger_assert_balanced(UUID);
    `);
  }
}
