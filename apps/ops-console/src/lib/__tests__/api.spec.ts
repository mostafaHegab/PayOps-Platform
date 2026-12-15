import { AxiosError, type AxiosResponse } from 'axios';
import { expect, it } from 'vitest';
import { getErrorMessage } from '../api';

const answered = (data: unknown) =>
  new AxiosError('Request failed', undefined, undefined, undefined, { data } as AxiosResponse);

it.each([
  [answered({ message: 'Moves no money' }), 'Moves no money'],
  [answered({ message: ['a is wrong', 'b is wrong'] }), 'a is wrong. b is wrong'],
  [answered('<html>Bad Gateway</html>'), 'Request failed'], // a proxy's error page
  [new AxiosError('Network Error'), 'Network Error'], // no answer at all
  [new Error('bug'), 'Something went wrong.'],
])('turns %s into "%s"', (error, expected) => {
  expect(getErrorMessage(error)).toBe(expected);
});
