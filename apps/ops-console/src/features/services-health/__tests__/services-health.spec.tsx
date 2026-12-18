import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AxiosError, type AxiosAdapter } from 'axios';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { api } from '../../../lib/api';
import { ServicesHealthPage } from '../ServicesHealthPage';

type Answer = { status: number; data: unknown } | 'no answer';

const originalAdapter = api.defaults.adapter;
let answers: Record<string, Answer>;

// Replaces only the network, so the handling of 503 in api.ts is tested too.
const adapter = vi.fn<AxiosAdapter>(async (config) => {
  const answer = answers[config.url ?? ''];
  if (!answer || answer === 'no answer') {
    throw new AxiosError('Network Error');
  }
  const response = { ...answer, statusText: '', headers: {}, config };
  if (!config.validateStatus?.(answer.status)) {
    throw new AxiosError('Bad status', undefined, config, null, response);
  }
  return response;
});

beforeEach(() => {
  adapter.mockClear();
  api.defaults.adapter = adapter;
  answers = {
    '/health/webhook-api': {
      status: 200,
      data: { status: 'ok', checks: { postgres: 'up', rabbitmq: 'up' } },
    },
    '/health/ledger-worker': {
      status: 503,
      data: { status: 'unavailable', checks: { postgres: 'down', rabbitmq: 'up' } },
    },
    '/health/ai-copilot': { status: 200, data: { status: 'ok', checks: {} } },
  };
});

afterEach(() => {
  api.defaults.adapter = originalAdapter;
});

/** The card of a service, by its heading. */
function card(title: string) {
  return within(screen.getByRole('heading', { name: title }).closest('section')!);
}

/** The value next to a label in a service's card. */
async function value(title: string, label: string) {
  return (await card(title).findByText(label)).nextElementSibling?.textContent;
}

it('shows each service with its dependencies', async () => {
  render(<ServicesHealthPage />);
  expect(await value('Webhook API', 'Status')).toBe('Healthy');
  expect(await value('Webhook API', 'PostgreSQL')).toBe('up');
  expect(await value('AI Copilot', 'Status')).toBe('Healthy');
  expect(await value('AI Copilot', 'Dependencies')).toBe('None');
});

it('shows which dependency is down when a service answers 503', async () => {
  render(<ServicesHealthPage />);
  expect(await value('Ledger Worker', 'Status')).toBe('Not ready');
  expect(await value('Ledger Worker', 'PostgreSQL')).toBe('down');
  expect(await value('Ledger Worker', 'RabbitMQ')).toBe('up');
});

it.each<[string, Answer]>([
  ['there is no answer', 'no answer'],
  ['the proxy answers 502', { status: 502, data: '<html>' }],
  ['the proxy answers 503 itself', { status: 503, data: '<html>' }],
])('shows a service as unreachable when %s, and the others as usual', async (_, answer) => {
  answers['/health/webhook-api'] = answer;
  render(<ServicesHealthPage />);
  expect(await value('Webhook API', 'Status')).toBe('Unreachable');
  expect(await value('AI Copilot', 'Status')).toBe('Healthy');
});

it('checks every service again on Refresh', async () => {
  answers['/health/webhook-api'] = 'no answer';
  render(<ServicesHealthPage />);
  expect(await value('Webhook API', 'Status')).toBe('Unreachable');

  answers['/health/webhook-api'] = { status: 200, data: { status: 'ok', checks: {} } };
  await userEvent.click(screen.getByRole('button', { name: 'Refresh' }));
  expect(await value('Webhook API', 'Status')).toBe('Healthy');
  expect(adapter).toHaveBeenCalledTimes(6);
});
