import { useState } from 'react';
import { Button } from '../../components/ui/Button';
import cardStyles from '../../components/ui/Card.module.css';
import { PageHeader } from '../../components/ui/PageHeader';
import { formatDateTime } from '../../lib/format';
import { ServiceHealthCard } from './ServiceHealthCard';

/** Whether each backend service is ready, and which of its dependencies are up. */
export function ServicesHealthPage() {
  const [check, setCheck] = useState(() => ({ number: 1, time: new Date().toISOString() }));

  function checkAgain() {
    setCheck({ number: check.number + 1, time: new Date().toISOString() });
  }

  return (
    <>
      <PageHeader
        title="Services Health"
        description={`Each service and what it depends on. Checked ${formatDateTime(check.time)}.`}
      >
        <Button onClick={checkAgain}>Refresh</Button>
      </PageHeader>
      {/* A new key replaces the cards, so they load again. */}
      <div key={check.number} className={cardStyles.grid}>
        <ServiceHealthCard service="webhook-api" title="Webhook API" icon="inbox" />
        <ServiceHealthCard service="ledger-worker" title="Ledger Worker" icon="ledger" />
        <ServiceHealthCard service="ai-copilot" title="AI Copilot" icon="chat" />
      </div>
    </>
  );
}
