import { useState } from 'react';
import { Button } from '../../components/ui/Button';
import cardStyles from '../../components/ui/Card.module.css';
import { PageHeader } from '../../components/ui/PageHeader';
import { useI18n } from '../../i18n';
import { ServiceHealthCard } from './ServiceHealthCard';

/** Whether each backend service is ready, and which of its dependencies are up. */
export function ServicesHealthPage() {
  const { t, formatDateTime } = useI18n();
  const [check, setCheck] = useState(() => ({ number: 1, time: new Date().toISOString() }));

  function checkAgain() {
    setCheck({ number: check.number + 1, time: new Date().toISOString() });
  }

  return (
    <>
      <PageHeader
        title={t.health.title}
        description={t.health.description(formatDateTime(check.time))}
      >
        <Button onClick={checkAgain}>{t.common.refresh}</Button>
      </PageHeader>
      {/* A new key replaces the cards, so they load again. */}
      <div key={check.number} className={cardStyles.grid}>
        <ServiceHealthCard service="webhook-api" title={t.health.webhookApi} icon="inbox" />
        <ServiceHealthCard service="ledger-worker" title={t.health.ledgerWorker} icon="ledger" />
        <ServiceHealthCard service="ai-copilot" title={t.health.copilot} icon="chat" />
      </div>
    </>
  );
}
