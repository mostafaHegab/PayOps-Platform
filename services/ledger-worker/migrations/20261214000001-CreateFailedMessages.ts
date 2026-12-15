import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Creates failed_messages: messages taken off a DLQ by DeadLettersConsumer, for operations
 * staff to inspect and requeue. Unlike the ledger it isn't append-only: status moves from
 * pending to requeued. A new table, so nothing running depends on it (expand).
 */
export class CreateFailedMessages20261214000001 implements MigrationInterface {
  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE failed_messages (
        id               UUID         PRIMARY KEY,
        source_queue     VARCHAR(255) NOT NULL,
        message_id       VARCHAR(300),
        reason           VARCHAR(64)  NOT NULL,
        last_error       VARCHAR(300),
        attempts         INTEGER,
        headers          JSONB        NOT NULL,
        body             TEXT         NOT NULL,
        status           VARCHAR(16)  NOT NULL DEFAULT 'pending'
          CONSTRAINT chk_failed_messages_status CHECK (status IN ('pending','requeued')),
        dead_lettered_at TIMESTAMPTZ  NOT NULL DEFAULT now(),
        requeued_at      TIMESTAMPTZ
      )
    `);
    await queryRunner.query(
      'CREATE INDEX idx_failed_messages_dead_lettered_at_id ON failed_messages (dead_lettered_at, id)',
    );
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP TABLE failed_messages');
  }
}
