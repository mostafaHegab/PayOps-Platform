import { useEffect, useState } from 'react';
import { Badge, type Tone } from '../../components/ui/Badge';
import { Card, Field } from '../../components/ui/Card';
import cardStyles from '../../components/ui/Card.module.css';
import type { IconName } from '../../components/ui/Icon';
import { Spinner } from '../../components/ui/Spinner';
import { useI18n } from '../../i18n';
import { getServiceReadiness, type ServiceName, type ServiceReadiness } from './api';

const dependencyNames: Record<string, string> = {
  postgres: 'PostgreSQL',
  redis: 'Redis',
  rabbitmq: 'RabbitMQ',
};

interface ServiceHealthCardProps {
  service: ServiceName;
  title: string;
  icon: IconName;
}

/**
 * One service's status and its dependencies. It sends its own request, so a service that is
 * down doesn't hold up the others. The page gives it a new `key` to check again.
 */
export function ServiceHealthCard({ service, title, icon }: ServiceHealthCardProps) {
  // null while loading.
  const [result, setResult] = useState<ServiceReadiness | 'unreachable' | null>(null);

  useEffect(() => {
    let ignore = false; // set when the card is gone before the answer arrives
    getServiceReadiness(service).then(
      (readiness) => !ignore && setResult(readiness),
      () => !ignore && setResult('unreachable'),
    );
    return () => {
      ignore = true;
    };
  }, [service]);

  return (
    <Card icon={icon} title={title}>
      {result === null ? <Spinner /> : <Result result={result} />}
    </Card>
  );
}

function Result({ result }: { result: ServiceReadiness | 'unreachable' }) {
  const { t } = useI18n();
  const badges: Record<ServiceReadiness['status'] | 'unreachable', { tone: Tone; text: string }> = {
    ok: { tone: 'teal', text: t.health.healthy },
    unavailable: { tone: 'amber', text: t.health.notReady },
    unreachable: { tone: 'red', text: t.health.unreachable },
  };

  if (result === 'unreachable') {
    return (
      <>
        <dl className={cardStyles.fields}>
          <Field label={t.fields.status} value={<Badge {...badges.unreachable} />} />
        </dl>
        <p>{t.health.noAnswer}</p>
      </>
    );
  }
  const checks = Object.entries(result.checks);
  return (
    <dl className={cardStyles.fields}>
      <Field label={t.fields.status} value={<Badge {...badges[result.status]} />} />
      {checks.map(([name, status]) => (
        <Field
          key={name}
          label={dependencyNames[name] ?? name}
          value={<Badge tone={status === 'up' ? 'teal' : 'red'} text={t.health[status]} />}
        />
      ))}
      {checks.length === 0 && (
        <Field label={t.health.dependencies} value={t.health.noDependencies} />
      )}
    </dl>
  );
}
