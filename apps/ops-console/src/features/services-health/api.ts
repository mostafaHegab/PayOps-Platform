import { api } from '../../lib/api';

/** One entry per dependency the service checks; none if it has no dependencies. */
export type DependencyChecks = Record<string, 'up' | 'down'>;

/** What a service's /readyz answers, with 200 (ok) or 503 (unavailable). */
export interface ServiceReadiness {
  status: 'ok' | 'unavailable';
  checks: DependencyChecks;
}

/** The services the proxy has a health route for (nginx/default.conf.template, vite.config.ts). */
export type ServiceName = 'webhook-api' | 'ledger-worker' | 'ai-copilot';

/**
 * Asks a service whether it is ready.
 * @throws When the service can't be reached, or something else answered in its place.
 */
export async function getServiceReadiness(service: ServiceName): Promise<ServiceReadiness> {
  const response = await api.get<Partial<ServiceReadiness> | undefined>(`/health/${service}`, {
    // A service gives its own checks 1.5 s, so after 5 s no answer is coming.
    timeout: 5_000,
    // 503 is a normal answer here: the service is up and says which dependency is down.
    validateStatus: (status) => status === 200 || status === 503,
  });
  const { status, checks } = response.data ?? {};
  // A proxy in front of the service can send a 503 too, with its own body.
  if ((status !== 'ok' && status !== 'unavailable') || !checks) {
    throw new Error('Not a readiness answer');
  }
  return { status, checks };
}
