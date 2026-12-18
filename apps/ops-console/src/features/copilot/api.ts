import { api } from '../../lib/api';

/** The service's limit for one message. */
export const MAX_MESSAGE_LENGTH = 4000;

/** Sends one message to the AI Copilot. It sees only this message, not the earlier ones. */
export async function sendMessage(message: string): Promise<string> {
  const response = await api.post<{ answer: string }>('/v1/chat', { message });
  return response.data.answer;
}
