import { Badge } from '../../components/ui/Badge';
import type { DeadLetterStatus } from './api';

/** Whether the message still waits for a decision. */
export function DeadLetterStatusBadge({ status }: { status: DeadLetterStatus }) {
  return <Badge tone={status === 'pending' ? 'amber' : 'teal'} text={status} />;
}
