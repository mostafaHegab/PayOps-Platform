import { api } from '../../lib/api';

export type DeadLetterStatus = 'pending' | 'requeued';

/** A message the ledger worker gave up on. */
export interface DeadLetter {
  id: string;
  /** The queue it failed in; a requeue sends it back there. */
  sourceQueue: string;
  messageId: string | null;
  reason: string;
  lastError: string | null;
  attempts: number | null;
  status: DeadLetterStatus;
  deadLetteredAt: string;
  requeuedAt: string | null;
}

export interface DeadLetterDetail extends DeadLetter {
  headers: object;
  /** As it was delivered: usually JSON, but not always. */
  body: string;
}

export interface DeadLettersPageResult {
  items: DeadLetter[];
  /** Send it back to get the next page; null on the last one. */
  nextCursor: string | null;
}

/** Number of dead letters matching the filters. */
export interface DeadLetterStats {
  total: number;
  pending: number;
  requeued: number;
}

/** Query parameters of the list and the statistics. Axios leaves out the ones that are undefined. */
export interface DeadLetterFilters {
  messageId?: string;
  status?: string;
  deadLetteredFrom?: string;
  deadLetteredTo?: string;
}

/** Gets one page of dead letters, newest first. */
export async function getDeadLetters(
  filters: DeadLetterFilters,
  cursor?: string,
): Promise<DeadLettersPageResult> {
  const response = await api.get<DeadLettersPageResult>('/dead-letters', {
    params: { ...filters, cursor },
  });
  return response.data;
}

/** Counts the dead letters matching the filters, per status. */
export async function getDeadLetterStats(filters: DeadLetterFilters): Promise<DeadLetterStats> {
  const response = await api.get<DeadLetterStats>('/dead-letters/stats', { params: filters });
  return response.data;
}

/** Gets one dead letter with its body and headers. The id comes from the URL, so it's encoded. */
export async function getDeadLetter(id: string): Promise<DeadLetterDetail> {
  const response = await api.get<DeadLetterDetail>(`/dead-letters/${encodeURIComponent(id)}`);
  return response.data;
}

/** Sends a pending dead letter back to its queue. */
export async function requeueDeadLetter(id: string): Promise<void> {
  await api.post(`/dead-letters/${encodeURIComponent(id)}/requeue`);
}

/** Deletes a dead letter for good. */
export async function deleteDeadLetter(id: string): Promise<void> {
  await api.delete(`/dead-letters/${encodeURIComponent(id)}`);
}

/** The AI Copilot's reading of why a dead letter failed. Closed lists, checked by the service. */
export interface DeadLetterClassification {
  category:
    | 'invalid_payload'
    | 'data_conflict'
    | 'database_unavailable'
    | 'timeout'
    | 'code_bug'
    | 'unknown';
  action: 'requeue' | 'fix_then_requeue' | 'discard' | 'investigate';
  confidence: 'low' | 'medium' | 'high';
  /** One or two plain sentences, at most 300 characters. */
  summary: string;
}

/**
 * Asks the AI Copilot to classify a dead letter (a paid model call each time; nothing is
 * saved). Served by ai-copilot under /api/v1, not by ledger-worker.
 */
export async function classifyDeadLetter(id: string): Promise<DeadLetterClassification> {
  const response = await api.post<DeadLetterClassification>(
    `/v1/dead-letters/${encodeURIComponent(id)}/classification`,
  );
  return response.data;
}
