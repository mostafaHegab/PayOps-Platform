import { useEffect, useState } from 'react';
import { Badge, type Tone } from '../../components/ui/Badge';
import { Card, Field } from '../../components/ui/Card';
import cardStyles from '../../components/ui/Card.module.css';
import type { IconName } from '../../components/ui/Icon';
import { Spinner } from '../../components/ui/Spinner';
import { getServiceReadiness, type ServiceName, type ServiceReadiness } from './api';

const dependencyNames: Record<string, string> = {
  postgres: 'PostgreSQL',
  redis: 'Redis',
  rabbitmq: 'RabbitMQ',
};

const badges: Record<ServiceReadiness['status'] | 'unreachable', { tone: Tone; text: string }> = {
  ok: { tone: 'teal', text: 'Healthy' },
  unavailable: { tone: 'amber', text: 'Not ready' },
  unreachable: { tone: 'red', text: 'Unreachable' },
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
  if (result === 'unreachable') {
    return (
      <>
        <dl className={cardStyles.fields}>
          <Field label="Status" value={<Badge {...badges.unreachable} />} />
        </dl>
        <p>No answer, so the state of its dependencies is unknown.</p>
      </>
    );
  }
  const checks = Object.entries(result.checks);
  return (
    <dl className={cardStyles.fields}>
      <Field label="Status" value={<Badge {...badges[result.status]} />} />
      {checks.map(([name, status]) => (
        <Field
          key={name}
          label={dependencyNames[name] ?? name}
          value={<Badge tone={status === 'up' ? 'teal' : 'red'} text={status} />}
        />
      ))}
      {checks.length === 0 && <Field label="Dependencies" value="None" />}
    </dl>
  );
}
