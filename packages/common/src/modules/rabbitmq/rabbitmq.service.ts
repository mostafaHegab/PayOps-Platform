import { Inject, Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import amqp from 'amqplib';

export interface RabbitmqExchange {
  name: string;
  /** topic: route by pattern (`webhook.#`); fanout: every bound queue gets every message. */
  type: 'topic' | 'fanout' | 'direct';
}

export interface RabbitmqQueueBinding {
  /** Exchange to bind to; list it in `exchanges` too so it exists before the binding. */
  exchange: string;
  /** Routing-key pattern, e.g. `webhook.#` (topic exchanges: `*` = one word, `#` = zero or more). */
  pattern: string;
}

export interface RabbitmqQueue {
  /** Durable queue name, owned by the consuming service (e.g. `ledger-worker.webhook-events`). */
  name: string;
  bindings: RabbitmqQueueBinding[];
}

export interface RabbitmqModuleOptions {
  /** Exchanges this service publishes to or binds queues to; asserted at startup. */
  exchanges: RabbitmqExchange[];
  /** Queues this service consumes from; asserted as durable and bound at startup. */
  queues?: RabbitmqQueue[];
  /**
   * Max unacknowledged messages the broker delivers to this process at once (consumer
   * channel). Bounds memory and in-flight work; the rest wait in the queue. Default 10.
   */
  prefetch?: number;
}

/** A delivered message, parsed. */
export interface ConsumedMessage {
  /** JSON-parsed body. Not validated: the handler must check its shape. */
  body: unknown;
  routingKey: string;
  messageId: string | undefined;
  headers: Record<string, unknown>;
  /** True when the broker delivered this message before (e.g. a consumer died before acking). */
  redelivered: boolean;
}

/** Handles one message. Resolve to ack it; reject to nack it (see RabbitmqService.consume). */
export type MessageHandler = (message: ConsumedMessage) => Promise<void>;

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
const DEFAULT_PREFETCH = 10;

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
  /** Separate channel for consuming, so prefetch and consumer errors don't affect publishing. */
  private consumerChannel?: amqp.Channel;
  private readonly consumerTags: string[] = [];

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
    for (const queue of this.options.queues ?? []) {
      // durable: the queue (and its persistent messages) survive a broker restart, so events
      // published while this service is down wait for it instead of being dropped.
      await this.channel.assertQueue(queue.name, { durable: true });
      for (const { exchange, pattern } of queue.bindings) {
        await this.channel.bindQueue(queue.name, exchange, pattern);
      }
    }
    this.logger.log(
      {
        exchanges: this.options.exchanges.map((e) => e.name),
        queues: (this.options.queues ?? []).map((q) => q.name),
      },
      'RabbitMQ connected',
    );
  }

  /**
   * Cancels consumers, then closes the channels and the connection, on shutdown. Errors are logged, not thrown,
   * so a broker that is already gone doesn't block the rest of the shutdown.
   */
  async onModuleDestroy(): Promise<void> {
    try {
      // Stop deliveries first. Messages delivered but not yet acked go back to the queue when
      // the channel closes and are redelivered later (at-least-once).
      for (const tag of this.consumerTags) {
        await this.consumerChannel?.cancel(tag);
      }
      await this.consumerChannel?.close();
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
   * Starts consuming `queue` (declared via `RabbitmqModule.forRoot({ queues })`). Each message
   * body is parsed as JSON and passed to `handler`, one at a time per delivery, with up to
   * `prefetch` in flight.
   *
   * Acknowledgement: the message is acked after `handler` resolves, so a crash mid-handler
   * means redelivery, never loss (handlers must be idempotent). If the body isn't JSON or the
   * handler rejects, the message is nacked without requeue and the error is logged; with no
   * dead-letter exchange configured on the queue, the broker discards it. Retries and a DLQ
   * are not implemented yet.
   *
   * Call it after module init (e.g. in onApplicationBootstrap), when the connection is open.
   * @param queue Queue name.
   * @param handler Called for each message; resolve to ack, reject to nack.
   * @throws Error if the connection isn't open.
   */
  async consume(queue: string, handler: MessageHandler): Promise<void> {
    const connection = this.connection;
    if (!connection) {
      throw new Error('RabbitMQ connection is not open');
    }
    if (!this.consumerChannel) {
      this.consumerChannel = await connection.createChannel();
      await this.consumerChannel.prefetch(this.options.prefetch ?? DEFAULT_PREFETCH);
    }
    const channel = this.consumerChannel;

    const { consumerTag } = await channel.consume(queue, (msg) => {
      // null means the broker cancelled the consumer (e.g. the queue was deleted).
      if (!msg) {
        this.logger.warn({ queue }, 'RabbitMQ consumer cancelled by the broker');
        return;
      }
      void this.handleDelivery(channel, queue, msg, handler);
    });
    this.consumerTags.push(consumerTag);
    this.logger.log({ queue }, 'RabbitMQ consumer started');
  }

  /**
   * Parses one delivery, runs the handler, then acks it, or nacks it without requeue if
   * parsing or the handler fails. Never throws: errors are logged.
   * @param channel Channel the message arrived on (acks must use the same channel).
   * @param queue Queue name, for logs.
   * @param msg The raw delivery.
   * @param handler The consumer's handler.
   */
  private async handleDelivery(
    channel: amqp.Channel,
    queue: string,
    msg: amqp.ConsumeMessage,
    handler: MessageHandler,
  ): Promise<void> {
    // amqplib types messageId as `any`; narrow it.
    const messageId =
      typeof msg.properties.messageId === 'string' ? msg.properties.messageId : undefined;
    try {
      const body: unknown = JSON.parse(msg.content.toString('utf8'));
      await handler({
        body,
        routingKey: msg.fields.routingKey,
        messageId,
        headers: msg.properties.headers ?? {},
        redelivered: msg.fields.redelivered,
      });
      channel.ack(msg);
    } catch (err) {
      // requeue=false: requeueing a message that always fails would loop forever.
      this.logger.error(
        { err, queue, message_id: messageId, routing_key: msg.fields.routingKey },
        'message handling failed; discarding (no retry/DLQ yet)',
      );
      try {
        channel.nack(msg, false, false);
      } catch (nackErr) {
        // The channel may already be closed (shutdown); the broker then requeues the message.
        this.logger.error({ err: nackErr, queue }, 'could not nack message');
      }
    }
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
