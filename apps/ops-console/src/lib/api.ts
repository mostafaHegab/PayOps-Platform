import axios from 'axios';
import { getMessages } from '../i18n';
import { getLanguage } from '../i18n/language';

/** The axios instance every API call uses. */
export const api = axios.create({
  baseURL: '/api',
  // Give up after 22 s. Slightly longer than nginx (18 s) and the ingress (20 s), so their
  // error arrives first.
  timeout: 22_000,
});

// The console's language, not the browser's. Only the AI Copilot uses it, for the text it writes.
api.interceptors.request.use((config) => {
  config.headers.set('Accept-Language', getLanguage());
  return config;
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

/**
 * The text to show for a failed request: the API's own message when it sent one. The services
 * answer in English; the current language translates the messages it knows.
 */
export function getErrorMessage(error: unknown): string {
  const { translate } = getMessages().errors;
  if (error instanceof ApiError) {
    return translate(error.message);
  }
  if (axios.isAxiosError<{ message?: string | string[] }>(error)) {
    const message = error.response?.data?.message;
    // NestJS sends a list of messages for validation errors.
    return Array.isArray(message)
      ? message.map(translate).join('. ')
      : translate(message ?? error.message);
  }
  return translate('Something went wrong.');
}
