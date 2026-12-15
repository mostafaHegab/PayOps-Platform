import { Inject, Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import amqp from 'amqplib';
import { fullJitterDelayMs } from '../../utils';
import type {
  ConsumeOptions,
  ConsumerRegistration,
  MessageHandler,
  PublishOptions,
  RabbitmqModuleOptions,
} from './rabbitmq.interfaces';

export const RABBITMQ_OPTIONS = Symbol('RABBITMQ_OPTIONS');

/** Fail fast if the broker doesn't accept the connection (every outbound call has a timeout). */
const CONNECT_TIMEOUT_MS = 5_000;
/** Max wait for the broker to confirm (ack) a published message. */
const PUBLISH_CONFIRM_TIMEOUT_MS = 3_000;
const DEFAULT_PREFETCH = 10;

/** Reconnect backoff: the n-th wait is random in [0, min(MAX, BASE * 2^n)] ("full jitter"). */
export const RECONNECT_BASE_DELAY_MS = 500;
export const RECONNECT_MAX_DELAY_MS = 30_000;
/**
 * Attempts before giving up (about 5 minutes on average). Then isAlive() turns false, the
 * liveness probe fails and Kubernetes restarts the pod, which starts over cleanly.
 */
export const MAX_RECONNECT_ATTEMPTS = 20;

/**
 * One AMQP connection per service, configured from the RABBITMQ_* settings (see
 * `RabbitMqEnvironmentVariables`), with a confirm channel for publishing and a separate
 * channel for consuming.
 *
 * The publish channel is a *confirm* channel: the broker acks every message once it has taken
 * responsibility for it (routed it, and written it to disk for durable queues), and
 * publish() resolves only then. A plain channel's publish only writes to the socket, so a
 * message can be lost with no error if the connection drops right after.
 *
 * Startup: onModuleInit connects and asserts the configured exchanges and queues as durable.
 * If the broker is unreachable the app fails to start (the kubelet restarts it).
 *
 * Reconnect: if the connection, either channel or a consumer is lost after startup (broker
 * restart, network drop, channel error, queue deleted), everything is torn down and rebuilt:
 * connect, assert exchanges/queues/bindings, re-subscribe every consumer. Attempts are spaced
 * with exponential backoff and full jitter, so many pods don't reconnect in lockstep, and
 * capped at MAX_RECONNECT_ATTEMPTS. While disconnected, isHealthy() is false (readiness 503)
 * and publish() throws at once. Messages that were delivered but not acked on the old channel
 * are redelivered by the broker (at-least-once), so consumers must stay idempotent.
 *
 * onModuleDestroy stops reconnecting, cancels consumers, then closes the channels and the
 * connection (SIGTERM).
 */
@Injectable()
export class RabbitmqService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(RabbitmqService.name);
  // The current connection and its channels; all undefined while disconnected. amqplib 2:
  // connect() returns a ChannelModel (the connection plus channel factories).
  private connection?: amqp.ChannelModel;
  private channel?: amqp.ConfirmChannel;
  /** Separate channel for consuming, so prefetch and consumer errors don't affect publishing. */
  private consumerChannel?: amqp.Channel;
  private consumerTags: string[] = [];
  private readonly consumers: ConsumerRegistration[] = [];
  /** Why the last connection was lost; kept until a reconnect succeeds. For logs and /readyz. */
  private lostReason?: string;
  private reconnectTimer?: NodeJS.Timeout;
  private reconnectAttempts = 0;
  private gaveUp = false;
  private shuttingDown = false;

  /**
   * @param config Reads the RABBITMQ_* connection settings.
   * @param options Exchanges and queues to assert (from `RabbitmqModule.forRoot`).
   */
  constructor(
    private readonly config: ConfigService,
    @Inject(RABBITMQ_OPTIONS) private readonly options: RabbitmqModuleOptions,
  ) {}

  /**
   * Connects and asserts every configured exchange and queue. Rejects (and so stops app
   * startup) if the broker is unreachable within CONNECT_TIMEOUT_MS or an exchange exists
   * with a different type. No retries here: a failed start is retried by the kubelet.
   */
  async onModuleInit(): Promise<void> {
    await this.connect();
    this.logger.log(
      {
        exchanges: this.options.exchanges.map((e) => e.name),
        queues: (this.options.queues ?? []).map((q) => q.name),
      },
      'RabbitMQ connected',
    );
  }

  /**
   * Stops reconnecting, cancels consumers, then closes the channels and the connection.
   * Errors are logged, not thrown, so a broker that is already gone doesn't block the rest of
   * the shutdown.
   */
  async onModuleDestroy(): Promise<void> {
    this.shuttingDown = true;
    clearTimeout(this.reconnectTimer);
    // Detach first, so the 'close' events our own close() causes aren't seen as a lost connection.
    const { connection, channel, consumerChannel, consumerTags } = this;
    this.connection = this.channel = this.consumerChannel = undefined;
    if (!connection) {
      return;
    }
    try {
      // Stop deliveries first. Messages delivered but not yet acked go back to the queue when
      // the channel closes and are redelivered later (at-least-once).
      for (const tag of consumerTags) {
        await consumerChannel?.cancel(tag);
      }
      await consumerChannel?.close();
      await channel?.close();
      await connection.close();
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
          // AMQP carries the TTL as a string of milliseconds.
          expiration:
            options.expirationMs === undefined
              ? undefined
              : String(Math.max(0, Math.round(options.expirationMs))),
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
   * `prefetch` in flight. The consumer is remembered and re-subscribed after a reconnect.
   *
   * Acknowledgement: the message is acked after `handler` resolves, so a crash mid-handler
   * means redelivery, never loss (handlers must be idempotent). If the body isn't JSON or the
   * handler rejects, the message is nacked without requeue and the error is logged: the broker
   * dead-letters it if the queue has a dead-letter exchange (`arguments` in RabbitmqQueue),
   * and discards it otherwise. Retrying with a delay is up to the handler (re-publish to a
   * retry queue, then resolve).
   *
   * Call it after module init (e.g. in onApplicationBootstrap), when the connection is open.
   * @param queue Queue name.
   * @param handler Called for each message; resolve to ack, reject to nack.
   * @param options `raw: true` passes the body as a string, unparsed (see ConsumeOptions).
   * @throws Error if the connection isn't open.
   */
  async consume(
    queue: string,
    handler: MessageHandler,
    options: ConsumeOptions = {},
  ): Promise<void> {
    const connection = this.connection;
    if (!connection) {
      throw new Error('RabbitMQ connection is not open');
    }
    const registration: ConsumerRegistration = { queue, handler, options };
    this.consumerChannel ??= await this.openConsumerChannel(connection);
    this.consumerTags.push(await this.subscribe(this.consumerChannel, registration));
    this.consumers.push(registration);
    this.logger.log({ queue }, 'RabbitMQ consumer started');
  }

  /**
   * For readiness: connected, with the channels open and every consumer subscribed.
   * @returns false while reconnecting, after giving up, and before startup.
   */
  isHealthy(): boolean {
    return this.connection !== undefined;
  }

  /**
   * For liveness: false only after MAX_RECONNECT_ATTEMPTS failed in a row. Only a restart
   * helps then, so the liveness probe should fail. Reconnecting is still "alive".
   * @returns false once reconnecting has given up.
   */
  isAlive(): boolean {
    return !this.gaveUp;
  }

  /**
   * Why isHealthy() is false, for logs.
   * @returns The cause of the last lost connection (e.g. 'connection closed'), or undefined
   *   while connected or before the first connect.
   */
  getBrokenReason(): string | undefined {
    return this.connection ? undefined : this.lostReason;
  }

  /**
   * Opens a connection and sets everything up on it: publish channel, exchanges, queues,
   * bindings, consumer channel and consumers. The new connection becomes current only when
   * all of that succeeded; on failure it is closed and the error rethrown.
   * @throws Error if connecting or any setup step fails, or the connection closes meanwhile.
   */
  private async connect(): Promise<void> {
    // Credentials are only in the URL, which is never logged.
    const connection = await amqp.connect(this.buildUrl(), { timeout: CONNECT_TIMEOUT_MS });
    let closedDuringSetup = false;
    // 'error' is always followed by 'close'; 'close' drives the recovery. An 'error' event
    // without a listener would crash the process, so log it.
    connection.on('error', (err: Error) => this.logger.warn({ err }, 'RabbitMQ connection error'));
    connection.on('close', () => {
      if (this.connection === connection) {
        this.handleConnectionLost('connection closed');
      } else {
        closedDuringSetup = true; // not current yet (or a connection we already dropped)
      }
    });
    try {
      const channel = await connection.createConfirmChannel();
      this.watchChannel(channel, connection, 'publish channel');
      for (const { name, type } of this.options.exchanges) {
        await channel.assertExchange(name, type, { durable: true });
      }
      for (const queue of this.options.queues ?? []) {
        // durable: the queue (and its persistent messages) survive a broker restart, so events
        // published while this service is down wait for it instead of being dropped.
        await channel.assertQueue(queue.name, { durable: true, arguments: queue.arguments });
        for (const { exchange, pattern } of queue.bindings) {
          await channel.bindQueue(queue.name, exchange, pattern);
        }
      }
      let consumerChannel: amqp.Channel | undefined;
      const consumerTags: string[] = [];
      if (this.consumers.length > 0) {
        consumerChannel = await this.openConsumerChannel(connection);
        for (const registration of this.consumers) {
          consumerTags.push(await this.subscribe(consumerChannel, registration));
        }
      }
      if (closedDuringSetup) {
        throw new Error('RabbitMQ connection closed during setup');
      }
      this.connection = connection;
      this.channel = channel;
      this.consumerChannel = consumerChannel;
      this.consumerTags = consumerTags;
    } catch (err) {
      await connection.close().catch(() => undefined); // may already be closed
      throw err;
    }
  }

  /**
   * Opens the consuming channel with the configured prefetch and watches it for closing.
   * @param connection The connection to open it on.
   * @returns The new channel.
   */
  private async openConsumerChannel(connection: amqp.ChannelModel): Promise<amqp.Channel> {
    const channel = await connection.createChannel();
    this.watchChannel(channel, connection, 'consumer channel');
    await channel.prefetch(this.options.prefetch ?? DEFAULT_PREFETCH);
    return channel;
  }

  /**
   * Subscribes one consumer. If the broker cancels it (e.g. the queue was deleted), the
   * connection is treated as lost so the reconnect re-declares the queue and re-subscribes.
   * @param channel The consumer channel.
   * @param registration Queue and handler.
   * @returns The consumer tag, for cancelling on shutdown.
   */
  private async subscribe(
    channel: amqp.Channel,
    { queue, handler, options }: ConsumerRegistration,
  ): Promise<string> {
    const { consumerTag } = await channel.consume(queue, (msg) => {
      // null means the broker cancelled the consumer.
      if (!msg) {
        if (this.consumerChannel === channel) {
          this.handleConnectionLost(`consumer for ${queue} cancelled by the broker`);
        }
        return;
      }
      void this.handleDelivery(channel, queue, msg, handler, options);
    });
    return consumerTag;
  }

  /**
   * A channel can close on its own (e.g. a 404 on publish to a missing exchange) while the
   * connection stays open. Treat that like a lost connection: rebuild everything.
   * @param channel The channel to watch.
   * @param connection Its connection; events from a connection that is no longer current
   *   are ignored.
   * @param name For logs.
   */
  private watchChannel(channel: amqp.Channel, connection: amqp.ChannelModel, name: string): void {
    channel.on('error', (err: Error) =>
      this.logger.warn({ err, channel: name }, 'RabbitMQ channel error'),
    );
    channel.on('close', () => {
      if (this.connection === connection) {
        this.handleConnectionLost(`${name} closed`);
      }
    });
  }

  /**
   * Drops the current connection and schedules a reconnect. Runs once per lost connection:
   * it clears this.connection first, so the other close events that follow (the
   * connection's channels close with it) no longer match and are ignored.
   * @param reason What happened, for logs and getBrokenReason().
   */
  private handleConnectionLost(reason: string): void {
    const lost = this.connection;
    if (!lost || this.shuttingDown) {
      return;
    }
    this.connection = this.channel = this.consumerChannel = undefined;
    this.consumerTags = [];
    this.lostReason = reason;
    this.logger.warn({ reason }, 'RabbitMQ connection lost; reconnecting');
    // If only a channel closed, the connection is still open: close it so nothing leaks.
    void lost.close().catch(() => undefined);
    this.scheduleReconnect();
  }

  /**
   * Waits a backoff delay, then tries to reconnect; gives up after MAX_RECONNECT_ATTEMPTS.
   */
  private scheduleReconnect(): void {
    if (this.shuttingDown) {
      return;
    }
    if (this.reconnectAttempts >= MAX_RECONNECT_ATTEMPTS) {
      this.gaveUp = true;
      this.logger.error(
        { attempts: this.reconnectAttempts, reason: this.lostReason },
        'RabbitMQ reconnect gave up; liveness now fails so the pod is restarted',
      );
      return;
    }
    const delayMs = reconnectDelayMs(this.reconnectAttempts);
    this.reconnectAttempts += 1;
    this.reconnectTimer = setTimeout(() => void this.reconnect(), delayMs);
    // Don't keep the process alive just for this timer.
    this.reconnectTimer.unref();
  }

  /**
   * One reconnect attempt. On success resets the attempt counter; on failure schedules the
   * next attempt. Never throws.
   */
  private async reconnect(): Promise<void> {
    if (this.shuttingDown) {
      return;
    }
    try {
      await this.connect();
    } catch (err) {
      this.logger.warn({ err, attempt: this.reconnectAttempts }, 'RabbitMQ reconnect failed');
      this.scheduleReconnect();
      return;
    }
    // Shutdown started while connect() was in flight: close what it just opened.
    if (this.shuttingDown) {
      const connection = this.connection;
      this.connection = this.channel = this.consumerChannel = undefined;
      await connection?.close().catch(() => undefined);
      return;
    }
    this.logger.log(
      { attempts: this.reconnectAttempts, reason: this.lostReason },
      'RabbitMQ reconnected',
    );
    this.reconnectAttempts = 0;
  }

  /**
   * Parses one delivery, runs the handler, then acks it, or nacks it without requeue if
   * parsing or the handler fails. Never throws: errors are logged.
   * @param channel Channel the message arrived on (acks must use the same channel).
   * @param queue Queue name, for logs.
   * @param msg The raw delivery.
   * @param handler The consumer's handler.
   * @param options The consumer's options (raw: don't parse the body).
   */
  private async handleDelivery(
    channel: amqp.Channel,
    queue: string,
    msg: amqp.ConsumeMessage,
    handler: MessageHandler,
    options: ConsumeOptions,
  ): Promise<void> {
    // amqplib types messageId as `any`; narrow it.
    const messageId =
      typeof msg.properties.messageId === 'string' ? msg.properties.messageId : undefined;
    try {
      const text = msg.content.toString('utf8');
      const body: unknown = options.raw ? text : JSON.parse(text);
      await handler({
        body,
        routingKey: msg.fields.routingKey,
        messageId,
        headers: msg.properties.headers ?? {},
        redelivered: msg.fields.redelivered,
      });
    } catch (err) {
      // requeue=false: requeueing a message that always fails would loop forever.
      this.logger.error(
        { err, queue, message_id: messageId, routing_key: msg.fields.routingKey },
        'message handling failed; nacked (dead-lettered if the queue has a DLX, else discarded)',
      );
      try {
        channel.nack(msg, false, false);
      } catch (nackErr) {
        // The channel may already be closed (shutdown); the broker then requeues the message.
        this.logger.error({ err: nackErr, queue }, 'could not nack message');
      }
      return;
    }
    try {
      channel.ack(msg);
    } catch (err) {
      // The channel closed while the handler ran (connection lost or shutdown). The broker
      // redelivers the message on the next channel; idempotent handlers make that safe.
      this.logger.warn(
        { err, queue, message_id: messageId },
        'could not ack message; the broker will redeliver it',
      );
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

/**
 * Delay before reconnect attempt `attempt` (0-based); see fullJitterDelayMs.
 * @param attempt 0 for the first retry.
 * @returns Delay in milliseconds.
 */
export function reconnectDelayMs(attempt: number): number {
  return fullJitterDelayMs(attempt, RECONNECT_BASE_DELAY_MS, RECONNECT_MAX_DELAY_MS);
}
