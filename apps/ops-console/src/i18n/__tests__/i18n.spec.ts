import { AxiosError } from 'axios';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { api, getErrorMessage } from '../../lib/api';
import { ar } from '../ar';
import { setLanguage } from '../language';

afterEach(() => setLanguage('en'));

describe('the first language', () => {
  async function load(saved: string | null, browser: string) {
    localStorage.clear();
    if (saved) localStorage.setItem('language', saved);
    vi.spyOn(navigator, 'language', 'get').mockReturnValue(browser);
    vi.resetModules(); // the module reads it once, when it loads
    return (await import('../language')).getLanguage();
  }

  it.each([
    [null, 'en-US', 'en'],
    [null, 'ar-EG', 'ar'],
    [null, 'fr-FR', 'en'],
    ['en', 'ar-EG', 'en'],
    ['ar', 'en-US', 'ar'],
    ['xx', 'en-US', 'en'],
  ])('saved %s, browser %s: %s', async (saved, browser, expected) => {
    expect(await load(saved, browser)).toBe(expected);
  });
});

it.each([
  [0, '0 حدث'],
  [1, 'حدث واحد'],
  [2, 'حدثان'],
  [3, '3 أحداث'],
  [10, '10 أحداث'],
  [11, '11 حدثًا'],
  [100, '100 حدث'],
  [1103, '1,103 أحداث'],
])('counts %i events in Arabic', (n, expected) => {
  expect(ar.chart.units.events.count(n)).toBe(expected);
});

it.each([
  ['Webhook event not found', 'حدث الدفع غير موجود'],
  ['Request failed with status code 502', 'فشل الطلب برمز الحالة 502'],
  ['timeout of 22000ms exceeded', 'انتهت مهلة الطلب'],
  // No translation: the detail in English is better than nothing.
  ['amountMinor must be an integer', 'amountMinor must be an integer'],
  ['toString', 'toString'],
])('shows the error "%s" in Arabic', (text, expected) => {
  setLanguage('ar');
  expect(getErrorMessage(new AxiosError(text))).toBe(expected);
});

it('asks the services for the language of the console', async () => {
  const adapter = vi.fn(async (config) => ({
    data: null,
    status: 200,
    statusText: 'OK',
    headers: {},
    config,
  }));

  await api.get('/x', { adapter });
  setLanguage('ar');
  await api.get('/x', { adapter });

  const sent = adapter.mock.calls.map(([config]) => config.headers.get('Accept-Language'));
  expect(sent).toEqual(['en', 'ar']);
});
