import { Badge, type Tone } from '../../components/ui/Badge';
import type { WebhookEvent } from './api';

const statusTones: Record<WebhookEvent['status'], Tone> = {
  succeeded: 'teal',
  pending: 'amber',
  failed: 'red',
};

/** The result of the operation at the provider. */
export function StatusBadge({ status }: { status: WebhookEvent['status'] }) {
  return <Badge tone={statusTones[status]} text={status} />;
}
