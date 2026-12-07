import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Creates the webhook_events table.
 *
 * Key design decisions:
 * - UNIQUE (provider, event_id): makes duplicate detection atomic via
 *   INSERT ... ON CONFLICT DO NOTHING — no separate SELECT round-trip.
 * - amount_minor BIGINT: money is always an integer in minor units (domain rule).
 * - operation / status VARCHAR: validated at the application layer (DTO enums);
 *   CHECK constraints enforce the same values at the database layer.
 * - received_at DEFAULT NOW(): filled by the database, not by application code.
 */
export class CreateWebhookEvents20261207000000 implements MigrationInterface {
  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE webhook_events (
        id                UUID         PRIMARY KEY DEFAULT gen_random_uuid(),
        provider          VARCHAR(128) NOT NULL,
        event_id          VARCHAR(128) NOT NULL,
        merchant_id       VARCHAR(128) NOT NULL,
        transaction_id    VARCHAR(128) NOT NULL,
        operation         VARCHAR(16)  NOT NULL
          CONSTRAINT chk_webhook_events_operation
            CHECK (operation IN ('purchase','authorize','capture','refund','void','chargeback')),
        status            VARCHAR(16)  NOT NULL
          CONSTRAINT chk_webhook_events_status
            CHECK (status IN ('pending','succeeded','failed')),
        amount_minor      BIGINT       NOT NULL
          CONSTRAINT chk_webhook_events_amount_minor CHECK (amount_minor >= 0),
        currency          CHAR(3)      NOT NULL,
        merchant_order_id VARCHAR(128) NOT NULL,
        occurred_at       TIMESTAMPTZ,
        metadata          JSONB,
        received_at       TIMESTAMPTZ  NOT NULL DEFAULT NOW(),

        CONSTRAINT uq_webhook_events_provider_event UNIQUE (provider, event_id)
      );

      CREATE INDEX idx_webhook_events_received_at ON webhook_events (received_at);
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      DROP INDEX IF EXISTS idx_webhook_events_received_at;
      DROP TABLE IF EXISTS webhook_events;
    `);
  }
}
