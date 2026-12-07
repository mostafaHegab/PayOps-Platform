import { Inject, Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import amqp from 'amqplib';

export interface RabbitmqExchange {
  name: string;
  /** topic: route by pattern (`webhook.#`); fanout: every bound queue gets every message. */
  type: 'topic' | 'fanout' | 'direct';
}

export interface RabbitmqModuleOptions {
  /** Exchanges this service publishes to; asserted (created if missing) at startup. */
  exchanges: RabbitmqExchange[];
}

export const RABBITMQ_OPTIONS = Symbol('RABBITMQ_OPTIONS');

export interface PublishOptions {
  /** AMQP message headers, e.g. `x-correlation-id`. */
  headers?: Record<string, string>;
  /**
   * Stable id consumers deduplicate on (their inbox table). Must be the same on every
   * redelivery of the same business event, so derive it from business keys, not a random id.
   */
  messageId?: string;
}

/** Fail fast if the broker doesn't accept the connection (every outbound call has a timeout). */
const CONNECT_TIMEOUT_MS = 5_000;
/** Max wait for the broker to confirm (ack) a published message. */
const PUBLISH_CONFIRM_TIMEOUT_MS = 3_000;

/**
 * One AMQP connection and channel per service, configured from the RABBITMQ_* settings
 * (see `RabbitMqEnvironmentVariables`).
 *
 * The channel is a *confirm* channel: the broker acks every message once it has taken
 * responsibility for it (routed it, and written it to disk for durable queues), and
 * publish() resolves only then. A plain channel's publish only writes to the socket, so a
 * message can be lost with no error if the connection drops right after.
 *
 * onModuleInit connects and asserts the configured exchanges as durable, so they exist
 * before the first publish and survive a broker restart. If the broker is unreachable the
 * app fails to start, which is what we want behind a readiness probe.
 * onModuleDestroy closes the channel, then the connection, on shutdown (SIGTERM).
 *
 * Not reconnect-safe yet: if the broker drops the connection after startup, publish()
 * throws until the service restarts.
 */
@Injectable()
export class RabbitmqService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(RabbitmqService.name);
  // amqplib 2: connect() returns a ChannelModel (the connection plus channel factories).
  private connection?: amqp.ChannelModel;
  private channel?: amqp.ConfirmChannel;

  /**
   * @param config Reads the RABBITMQ_* connection settings.
   * @param options Exchanges to assert at startup (from `RabbitmqModule.forRoot`).
   */
  constructor(
    private readonly config: ConfigService,
    @Inject(RABBITMQ_OPTIONS) private readonly options: RabbitmqModuleOptions,
  ) {}

  /**
   * Connects to the broker, opens one confirm channel and asserts every configured exchange as
   * durable. Rejects (and so stops app startup) if the broker is unreachable within
   * CONNECT_TIMEOUT_MS or an exchange exists with a different type.
   */
  async onModuleInit(): Promise<void> {
    // Credentials are only in the URL, which is never logged.
    this.connection = await amqp.connect(this.buildUrl(), { timeout: CONNECT_TIMEOUT_MS });
    this.channel = await this.connection.createConfirmChannel();
    for (const { name, type } of this.options.exchanges) {
      await this.channel.assertExchange(name, type, { durable: true });
    }
    this.logger.log({ exchanges: this.options.exchanges.map((e) => e.name) }, 'RabbitMQ connected');
  }

  /**
   * Closes the channel, then the connection, on shutdown. Errors are logged, not thrown,
   * so a broker that is already gone doesn't block the rest of the shutdown.
   */
  async onModuleDestroy(): Promise<void> {
    try {
      await this.channel?.close();
      await this.connection?.close();
      this.logger.log('RabbitMQ connection closed');
    } catch (err) {
      this.logger.error({ err }, 'error closing RabbitMQ connection');
    }
  }

  /**
   * Publishes `payload` as JSON and waits for the broker's confirm (ack).
   *
   * `persistent: true` asks the broker to write the message to disk; it only survives a
   * broker restart if the queue it lands in is durable too. A message that matches no bound
   * queue is acked and dropped: confirms prove the broker accepted it, not that anyone will
   * consume it.
   *
   * @param exchange Exchange name; must be one asserted via `RabbitmqModule.forRoot`.
   * @param routingKey Key the exchange routes on (e.g. `webhook.mockpay.purchase`).
   * @param payload Any JSON-serialisable value; sent as the message body.
   * @param options Headers and message id (see PublishOptions).
   * @returns Resolves once the broker has acked the message.
   * @throws Error if the channel isn't open, the broker nacks the message, or no confirm
   *   arrives within PUBLISH_CONFIRM_TIMEOUT_MS. The message may still have been delivered
   *   after a timeout, so callers must tolerate duplicates.
   */
  async publish(
    exchange: string,
    routingKey: string,
    payload: unknown,
    options: PublishOptions = {},
  ): Promise<void> {
    const channel = this.channel;
    if (!channel) {
      throw new Error('RabbitMQ channel is not open');
    }
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(
        () =>
          reject(
            new Error(`RabbitMQ publish not confirmed within ${PUBLISH_CONFIRM_TIMEOUT_MS} ms`),
          ),
        PUBLISH_CONFIRM_TIMEOUT_MS,
      );
      // On a confirm channel the last argument is called with an error on nack, or with
      // nothing on ack. The return value (write-buffer back-pressure) is irrelevant here:
      // we wait for the ack either way.
      channel.publish(
        exchange,
        routingKey,
        Buffer.from(JSON.stringify(payload)),
        {
          persistent: true,
          contentType: 'application/json',
          messageId: options.messageId,
          headers: options.headers ?? {},
        },
        (err: unknown) => {
          clearTimeout(timer);
          if (err) {
            reject(err instanceof Error ? err : new Error('RabbitMQ nacked the message'));
          } else {
            resolve();
          }
        },
      );
    });
  }

  /**
   * Builds the AMQP URL from the RABBITMQ_* settings. User, password and vhost are
   * URL-encoded (the default vhost "/" becomes "%2F"). The URL contains the password:
   * never log it.
   * @returns `amqp://user:password@host:port/vhost`
   */
  private buildUrl(): string {
    const host = this.config.getOrThrow<string>('RABBITMQ_HOST');
    const port = this.config.getOrThrow<number>('RABBITMQ_PORT');
    const user = encodeURIComponent(this.config.getOrThrow<string>('RABBITMQ_USER'));
    const password = encodeURIComponent(this.config.getOrThrow<string>('RABBITMQ_PASSWORD'));
    // The default vhost "/" must be encoded as %2F in the URL path.
    const vhost = encodeURIComponent(this.config.getOrThrow<string>('RABBITMQ_VHOST'));
    return `amqp://${user}:${password}@${host}:${port}/${vhost}`;
  }
}
