import { useI18n } from '../../i18n';
import { Badge, type Tone } from './Badge';

const operationTones: Record<string, Tone> = {
  purchase: 'blue',
  authorize: 'violet',
  capture: 'blue',
  refund: 'amber',
  void: 'grey',
  chargeback: 'red',
};

/** What the provider did. An operation we don't know yet is shown in grey. */
export function OperationBadge({ operation }: { operation: string }) {
  const { t } = useI18n();
  return (
    <Badge tone={operationTones[operation] ?? 'grey'} text={t.operations[operation] ?? operation} />
  );
}
