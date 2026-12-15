import { Badge, type Tone } from '../../components/ui/Badge';
import type { WebhookEvent } from './api';

const statusTones: Record<WebhookEvent['status'], Tone> = {
  succeeded: 'teal',
  pending: 'amber',
  failed: 'red',
};

const operationTones: Record<string, Tone> = {
  purchase: 'blue',
  authorize: 'violet',
  capture: 'blue',
  refund: 'amber',
  void: 'grey',
  chargeback: 'red',
};

/** The result of the operation at the provider. */
export function StatusBadge({ status }: { status: WebhookEvent['status'] }) {
  return <Badge tone={statusTones[status]} text={status} />;
}

/** What the provider did. An operation we don't know yet is shown in grey. */
export function OperationBadge({ operation }: { operation: string }) {
  return <Badge tone={operationTones[operation] ?? 'grey'} text={operation} />;
}
