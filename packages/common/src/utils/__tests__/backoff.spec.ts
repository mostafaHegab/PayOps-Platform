import { fullJitterDelayMs } from '../backoff';

describe('fullJitterDelayMs', () => {
  afterEach(() => jest.restoreAllMocks());

  it('doubles the ceiling per attempt (exponential backoff)', () => {
    jest.spyOn(Math, 'random').mockReturnValue(0.5);
    expect(fullJitterDelayMs(0, 500, 30_000)).toBe(250);
    expect(fullJitterDelayMs(1, 500, 30_000)).toBe(500);
    expect(fullJitterDelayMs(3, 500, 30_000)).toBe(2_000);
  });

  it('never exceeds the maximum, however many attempts', () => {
    jest.spyOn(Math, 'random').mockReturnValue(0.999999);
    expect(fullJitterDelayMs(50, 500, 30_000)).toBeLessThan(30_000);
    expect(fullJitterDelayMs(50, 500, 30_000)).toBeGreaterThan(29_999);
  });

  it('can pick anything from 0 up to the ceiling (full jitter)', () => {
    jest.spyOn(Math, 'random').mockReturnValue(0);
    expect(fullJitterDelayMs(5, 500, 30_000)).toBe(0);
  });
});
