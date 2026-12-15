import { EventEmitter } from 'node:events';
import { Logger } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import amqp from 'amqplib';
import {
  MAX_RECONNECT_ATTEMPTS,
  RECONNECT_BASE_DELAY_MS,
  RECONNECT_MAX_DELAY_MS,
  RabbitmqService,
  reconnectDelayMs,
} from '../rabbitmq.service';
import type { ConsumedMessage } from '../rabbitmq.interfaces';

/** In-memory stand-in for an amqplib channel: records calls, lets tests deliver messages. */
class FakeChannel extends EventEmitter {
  assertExchange = jest.fn(() => Promise.resolve());
  assertQueue = jest.fn(() => Promise.resolve());
  bindQueue = jest.fn(() => Promise.resolve());
  prefetch = jest.fn(() => Promise.resolve());
  cancel = jest.fn(() => Promise.resolve());
  close = jest.fn(() => Promise.resolve());
  ack = jest.fn();
  nack = jest.fn();
  /** Confirm channel publish: the broker acks at once. */
  publish = jest.fn(
    (
      _exchange: string,
      _routingKey: string,
      _content: Buffer,
      _options: amqp.Options.Publish,
      confirm: (err: unknown) => void,
    ) => {
      confirm(null);
      return true;
    },
  );
  /** Delivery callback per queue, as given to consume(). */
  readonly onMessage = new Map<string, (msg: amqp.ConsumeMessage | null) => void>();
  consume = jest.fn((queue: string, cb: (msg: amqp.ConsumeMessage | null) => void) => {
    this.onMessage.set(queue, cb);
    return Promise.resolve({ consumerTag: `tag-${queue}` });
  });
}

/** Stand-in for amqplib's ChannelModel (the connection). */
class FakeConnection extends EventEmitter {
  readonly channels: FakeChannel[] = [];
  close = jest.fn(() => Promise.resolve());
  createConfirmChannel = jest.fn(() => Promise.resolve(this.newChannel()));
  createChannel = jest.fn(() => Promise.resolve(this.newChannel()));

  /** The i-th channel opened on this connection (0 = publish, 1 = consumer). */
  channel(i: number): FakeChannel {
    const channel = this.channels[i];
    if (!channel) {
      throw new Error(`no channel ${i}`);
    }
    return channel;
  }

  private newChannel(): FakeChannel {
    const channel = new FakeChannel();
    this.channels.push(channel);
    return channel;
  }

  /** The broker drops the connection: amqplib emits 'error' then 'close'. */
  drop(): void {
    this.emit('error', new Error('Connection closed: 320 (CONNECTION-FORCED)'));
    this.emit('close');
  }
}

const config = {
  getOrThrow: (key: string) =>
    ({
      RABBITMQ_HOST: 'rabbitmq',
      RABBITMQ_PORT: 5672,
      RABBITMQ_USER: 'payops',
      RABBITMQ_PASSWORD: 'payops-local',
      RABBITMQ_VHOST: '/',
    })[key],
} as unknown as ConfigService;

const options = {
  exchanges: [{ name: 'webhook.events', type: 'topic' as const }],
  queues: [
    {
      name: 'ledger.events',
      bindings: [{ exchange: 'webhook.events', pattern: 'webhook.#' }],
      arguments: { 'x-dead-letter-exchange': '', 'x-dead-letter-routing-key': 'ledger.events.dlq' },
    },
  ],
};

const message = (body: unknown) =>
  ({
    content: Buffer.from(JSON.stringify(body)),
    fields: { routingKey: 'webhook.acme.purchase', redelivered: false },
    properties: { messageId: 'acme:evt_1', headers: {} },
  }) as unknown as amqp.ConsumeMessage;

describe('RabbitmqService reconnect', () => {
  let connections: FakeConnection[];
  let connect: jest.SpyInstance;
  let warn: jest.SpyInstance;
  let error: jest.SpyInstance;

  /** Makes the next amqp.connect() calls fail (true) or succeed (false), in order. */
  const failNext = (...outcomes: boolean[]) => {
    for (const fail of outcomes) {
      connect.mockImplementationOnce(() => {
        if (fail) {
          return Promise.reject(new Error('ECONNREFUSED'));
        }
        const connection = new FakeConnection();
        connections.push(connection);
        return Promise.resolve(connection);
      });
    }
  };

  /** The i-th connection amqp.connect() returned. */
  const conn = (i: number): FakeConnection => {
    const connection = connections[i];
    if (!connection) {
      throw new Error(`no connection ${i}`);
    }
    return connection;
  };

  /**
   * Runs every reconnect attempt that is due, including ones scheduled by earlier attempts.
   * Math.random is mocked to 0, so each backoff delay is 0 ms, but the fake clock turns a
   * 0 ms timer created during a tick into 1 ms: advancing by 0 would stop after the first
   * attempt. Advancing past the maximum delay runs the whole chain.
   */
  const runPendingReconnects = () => jest.advanceTimersByTimeAsync(RECONNECT_MAX_DELAY_MS);

  const start = async () => {
    const service = new RabbitmqService(config, options);
    await service.onModuleInit();
    return service;
  };

  beforeEach(() => {
    jest.useFakeTimers();
    // Full jitter picks random * ceiling; 0 makes every wait 0 ms so tests advance instantly.
    jest.spyOn(Math, 'random').mockReturnValue(0);
    connections = [];
    connect = jest.spyOn(amqp, 'connect').mockImplementation(() => {
      const connection = new FakeConnection();
      connections.push(connection);
      return Promise.resolve(connection as unknown as amqp.ChannelModel);
    });
    warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    error = jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    jest.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
  });

  afterEach(() => {
    jest.restoreAllMocks();
    jest.useRealTimers();
  });

  it('is healthy after startup', async () => {
    const service = await start();
    expect(service.isHealthy()).toBe(true);
    expect(service.isAlive()).toBe(true);
    expect(service.getBrokenReason()).toBeUndefined();
  });

  it('reconnects after the broker drops the connection and sets everything up again', async () => {
    const service = await start();
    const handler = jest.fn(() => Promise.resolve());
    await service.consume('ledger.events', handler);

    conn(0).drop();
    expect(service.isHealthy()).toBe(false);
    expect(service.getBrokenReason()).toBe('connection closed');

    await jest.advanceTimersByTimeAsync(0);

    expect(connect).toHaveBeenCalledTimes(2);
    expect(service.isHealthy()).toBe(true);
    const publishChannel = conn(1).channel(0);
    const consumerChannel = conn(1).channel(1);
    expect(publishChannel.assertExchange).toHaveBeenCalledWith('webhook.events', 'topic', {
      durable: true,
    });
    expect(publishChannel.bindQueue).toHaveBeenCalledWith(
      'ledger.events',
      'webhook.events',
      'webhook.#',
    );
    // The consumer is re-subscribed on the new connection and receives messages again.
    expect(consumerChannel.prefetch).toHaveBeenCalledWith(10);
    consumerChannel.onMessage.get('ledger.events')?.(message({ ok: true }));
    await jest.advanceTimersByTimeAsync(0);
    expect(handler).toHaveBeenCalledTimes(1);
    expect(consumerChannel.ack).toHaveBeenCalledTimes(1);
  });

  it('starts one reconnect per lost connection, however many close events follow', async () => {
    const service = await start();
    const publishChannel = conn(0).channel(0);

    // A dropped connection closes its channels too: three 'close' events, one reconnect.
    publishChannel.emit('close');
    conn(0).drop();
    await jest.advanceTimersByTimeAsync(0);

    expect(connect).toHaveBeenCalledTimes(2);
    expect(service.isHealthy()).toBe(true);
  });

  it('treats a channel that closes on its own as a lost connection and closes the old one', async () => {
    const service = await start();
    conn(0).channel(0).emit('close');

    expect(service.getBrokenReason()).toBe('publish channel closed');
    expect(conn(0).close).toHaveBeenCalled();
    await jest.advanceTimersByTimeAsync(0);
    expect(service.isHealthy()).toBe(true);
  });

  it('reconnects when the broker cancels a consumer', async () => {
    const service = await start();
    await service.consume('ledger.events', () => Promise.resolve());

    conn(0).channel(1).onMessage.get('ledger.events')?.(null);
    expect(service.getBrokenReason()).toBe('consumer for ledger.events cancelled by the broker');

    await jest.advanceTimersByTimeAsync(0);
    expect(service.isHealthy()).toBe(true);
    expect(conn(1).channel(1).consume).toHaveBeenCalledWith('ledger.events', expect.any(Function));
  });

  it('keeps retrying while the broker is down, then recovers and resets the attempt count', async () => {
    const service = await start();
    failNext(true, true, false);

    conn(0).drop();
    expect(service.isHealthy()).toBe(false);
    await runPendingReconnects();

    expect(connect).toHaveBeenCalledTimes(1 + 3); // startup + 2 failed + 1 successful attempt
    expect(service.isHealthy()).toBe(true);
    expect(warn).toHaveBeenCalledWith(
      expect.objectContaining({ attempt: 2 }),
      'RabbitMQ reconnect failed',
    );

    // A later outage gets the full number of attempts again: without the reset, the counter
    // would already be at 3 and this outage would hit the limit before the last attempt.
    failNext(...Array<boolean>(MAX_RECONNECT_ATTEMPTS - 1).fill(true), false);
    conn(1).drop();
    await runPendingReconnects();

    expect(connect).toHaveBeenCalledTimes(1 + 3 + MAX_RECONNECT_ATTEMPTS);
    expect(service.isHealthy()).toBe(true);
    expect(service.isAlive()).toBe(true);
  });

  it(`gives up after ${MAX_RECONNECT_ATTEMPTS} failed attempts and reports not alive`, async () => {
    const service = await start();
    failNext(...Array<boolean>(MAX_RECONNECT_ATTEMPTS).fill(true));

    conn(0).drop();
    await runPendingReconnects();

    expect(connect).toHaveBeenCalledTimes(1 + MAX_RECONNECT_ATTEMPTS);
    expect(service.isAlive()).toBe(false);
    expect(error).toHaveBeenCalledWith(
      expect.objectContaining({ attempts: MAX_RECONNECT_ATTEMPTS }),
      expect.stringContaining('gave up'),
    );
    // No further attempts are scheduled.
    expect(jest.getTimerCount()).toBe(0);
  });

  it('declares queues with their arguments', async () => {
    await start();
    expect(conn(0).channel(0).assertQueue).toHaveBeenCalledWith('ledger.events', {
      durable: true,
      arguments: { 'x-dead-letter-exchange': '', 'x-dead-letter-routing-key': 'ledger.events.dlq' },
    });
  });

  it('publishes a per-message expiration as whole milliseconds in a string', async () => {
    const service = await start();
    await service.publish(
      '',
      'ledger.events.retry',
      { a: 1 },
      {
        messageId: 'acme:evt_1',
        headers: { 'x-retry-attempt': 2 },
        expirationMs: 1234.6,
      },
    );
    expect(conn(0).channel(0).publish).toHaveBeenCalledWith(
      '',
      'ledger.events.retry',
      expect.any(Buffer),
      expect.objectContaining({
        persistent: true,
        messageId: 'acme:evt_1',
        headers: { 'x-retry-attempt': 2 },
        expiration: '1235',
      }),
      expect.any(Function),
    );
  });

  it('publishes without an expiration unless one is given', async () => {
    const service = await start();
    await service.publish('webhook.events', 'webhook.acme.purchase', {});
    const [, , , publishOptions] = conn(0).channel(0).publish.mock.calls[0] ?? [];
    expect(publishOptions?.expiration).toBeUndefined();
  });

  it('fails publish immediately while disconnected', async () => {
    const service = await start();
    conn(0).drop();
    await expect(service.publish('webhook.events', 'webhook.x', {})).rejects.toThrow(
      'RabbitMQ channel is not open',
    );
  });

  it('stops reconnecting on shutdown', async () => {
    const service = await start();
    conn(0).drop();

    await service.onModuleDestroy();
    await jest.advanceTimersByTimeAsync(RECONNECT_MAX_DELAY_MS);

    expect(connect).toHaveBeenCalledTimes(1);
  });

  it('does not treat its own shutdown as a lost connection', async () => {
    const service = await start();
    conn(0).close.mockImplementation(() => {
      conn(0).emit('close');
      return Promise.resolve();
    });

    await service.onModuleDestroy();
    await jest.advanceTimersByTimeAsync(RECONNECT_MAX_DELAY_MS);

    expect(connect).toHaveBeenCalledTimes(1);
    expect(warn).not.toHaveBeenCalledWith(expect.anything(), expect.stringContaining('lost'));
  });

  it('logs a failed ack (channel closed mid-handler) as redelivery, not as a discarded message', async () => {
    const service = await start();
    await service.consume('ledger.events', () => Promise.resolve());
    const consumerChannel = conn(0).channel(1);
    consumerChannel.ack.mockImplementation(() => {
      throw new Error('Channel closed');
    });

    consumerChannel.onMessage.get('ledger.events')?.(message({ ok: true }));
    await jest.advanceTimersByTimeAsync(0);

    expect(consumerChannel.nack).not.toHaveBeenCalled();
    expect(warn).toHaveBeenCalledWith(
      expect.objectContaining({ message_id: 'acme:evt_1' }),
      'could not ack message; the broker will redeliver it',
    );
  });
  it('nacks a body that is not JSON without calling the handler', async () => {
    const service = await start();
    const handler = jest.fn(() => Promise.resolve());
    await service.consume('ledger.events', handler);
    const consumerChannel = conn(0).channel(1);
    const notJson = { ...message(null), content: Buffer.from('{not json') } as amqp.ConsumeMessage;

    consumerChannel.onMessage.get('ledger.events')?.(notJson);
    await jest.advanceTimersByTimeAsync(0);

    expect(handler).not.toHaveBeenCalled();
    expect(consumerChannel.nack).toHaveBeenCalledWith(notJson, false, false);
  });

  it('passes the body as a string with raw: true, JSON or not, and keeps it after a reconnect', async () => {
    const service = await start();
    const handler = jest.fn<Promise<void>, [ConsumedMessage]>(() => Promise.resolve());
    await service.consume('ledger.events', handler, { raw: true });
    const notJson = { ...message(null), content: Buffer.from('{not json') } as amqp.ConsumeMessage;

    conn(0).channel(1).onMessage.get('ledger.events')?.(notJson);
    await jest.advanceTimersByTimeAsync(0);
    conn(0).drop();
    await jest.advanceTimersByTimeAsync(0);
    conn(1).channel(1).onMessage.get('ledger.events')?.(message({ ok: true }));
    await jest.advanceTimersByTimeAsync(0);

    expect(handler.mock.calls.map(([m]) => m.body)).toEqual(['{not json', '{"ok":true}']);
    expect(conn(0).channel(1).ack).toHaveBeenCalledTimes(1);
    expect(conn(1).channel(1).ack).toHaveBeenCalledTimes(1);
  });
});

describe('reconnectDelayMs', () => {
  afterEach(() => jest.restoreAllMocks());

  it('doubles the ceiling per attempt (exponential backoff)', () => {
    jest.spyOn(Math, 'random').mockReturnValue(0.999999);
    expect(reconnectDelayMs(0)).toBeCloseTo(RECONNECT_BASE_DELAY_MS, -1);
    expect(reconnectDelayMs(1)).toBeCloseTo(RECONNECT_BASE_DELAY_MS * 2, -1);
    expect(reconnectDelayMs(3)).toBeCloseTo(RECONNECT_BASE_DELAY_MS * 8, -1);
  });

  it('never exceeds the maximum delay', () => {
    jest.spyOn(Math, 'random').mockReturnValue(0.999999);
    expect(reconnectDelayMs(30)).toBeLessThanOrEqual(RECONNECT_MAX_DELAY_MS);
    expect(reconnectDelayMs(30)).toBeCloseTo(RECONNECT_MAX_DELAY_MS, -2);
  });

  it('picks anywhere from 0 up to the ceiling (full jitter)', () => {
    jest.spyOn(Math, 'random').mockReturnValue(0);
    expect(reconnectDelayMs(5)).toBe(0);
    jest.spyOn(Math, 'random').mockReturnValue(0.5);
    expect(reconnectDelayMs(2)).toBe(RECONNECT_BASE_DELAY_MS * 2);
  });
});
