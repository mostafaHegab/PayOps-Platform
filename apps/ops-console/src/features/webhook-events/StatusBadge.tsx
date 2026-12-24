import { Badge, type Tone } from '../../components/ui/Badge';
import { useI18n } from '../../i18n';
import type { WebhookEvent } from './api';

const statusTones: Record<WebhookEvent['status'], Tone> = {
  succeeded: 'teal',
  pending: 'amber',
  failed: 'red',
};

/** The result of the operation at the provider. */
export function StatusBadge({ status }: { status: WebhookEvent['status'] }) {
  const { t } = useI18n();
  return <Badge tone={statusTones[status]} text={t.statuses[status]} />;
}
