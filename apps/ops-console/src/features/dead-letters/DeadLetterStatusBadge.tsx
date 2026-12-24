import { Badge } from '../../components/ui/Badge';
import { useI18n } from '../../i18n';
import type { DeadLetterStatus } from './api';

/** Whether the message still waits for a decision. */
export function DeadLetterStatusBadge({ status }: { status: DeadLetterStatus }) {
  const { t } = useI18n();
  return <Badge tone={status === 'pending' ? 'amber' : 'teal'} text={t.statuses[status]} />;
}
