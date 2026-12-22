import axios from 'axios';

/** The axios instance every API call uses. */
export const api = axios.create({
  baseURL: '/api',
  // Give up after 22 s. Slightly longer than nginx (18 s) and the ingress (20 s), so their
  // error arrives first.
  timeout: 22_000,
});

/** A failed request made without axios (a streamed response), with the API's message. */
export class ApiError extends Error {
  /** The HTTP status, or for an error inside a stream, the status the API gave it. */
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

/** The text to show for a failed request: the API's own message when it sent one. */
export function getErrorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    return error.message;
  }
  if (axios.isAxiosError<{ message?: string | string[] }>(error)) {
    const message = error.response?.data?.message;
    // NestJS sends a list of messages for validation errors.
    return Array.isArray(message) ? message.join('. ') : (message ?? error.message);
  }
  return 'Something went wrong.';
}
