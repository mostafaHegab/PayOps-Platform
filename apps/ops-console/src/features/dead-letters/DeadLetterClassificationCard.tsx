import { useState } from 'react';
import { Button } from '../../components/ui/Button';
import { Card, Field } from '../../components/ui/Card';
import cardStyles from '../../components/ui/Card.module.css';
import { Spinner } from '../../components/ui/Spinner';
import { getErrorMessage } from '../../lib/api';
import { classifyDeadLetter, type DeadLetterClassification } from './api';
import styles from './deadLetters.module.css';

const CATEGORIES: Record<DeadLetterClassification['category'], string> = {
  invalid_payload: 'Invalid payload',
  data_conflict: 'Data conflict',
  database_unavailable: 'Database unavailable',
  timeout: 'Timeout',
  code_bug: 'Bug in the worker',
  unknown: 'Unknown',
};

const ACTIONS: Record<DeadLetterClassification['action'], string> = {
  requeue: 'Requeue it',
  fix_then_requeue: 'Fix the cause, then requeue',
  discard: 'Delete it (it can never succeed)',
  investigate: 'Investigate',
};

const CONFIDENCE: Record<DeadLetterClassification['confidence'], string> = {
  low: 'Low',
  medium: 'Medium',
  high: 'High',
};

/**
 * The AI Copilot's classification of a dead letter, on request: a paid model call, so it
 * isn't made until the user asks. A suggestion: requeuing or deleting stays the user's
 * decision, with the page's own buttons.
 */
export function DeadLetterClassificationCard({ id }: { id: string }) {
  const [result, setResult] = useState<DeadLetterClassification | null>(null);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function classify() {
    setRunning(true);
    setError(null);
    try {
      setResult(await classifyDeadLetter(id));
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setRunning(false);
    }
  }

  return (
    <Card icon="chat" title="AI Copilot" wide>
      <p className={styles.note}>
        Suggests the likely cause and next step from the reason, the attempts and a few checked
        fields of the body. It never sees the error message or the body's text, so check before
        acting.
      </p>
      {result && (
        <dl className={cardStyles.fields}>
          <Field label="Likely cause" value={CATEGORIES[result.category]} />
          <Field label="Suggested action" value={ACTIONS[result.action]} />
          <Field label="Confidence" value={CONFIDENCE[result.confidence]} />
          <Field label="Why" value={result.summary} />
        </dl>
      )}
      {running && <Spinner />}
      {error && (
        <p className={styles.note} role="alert">
          Couldn't classify it: {error}
        </p>
      )}
      <div className={styles.actions}>
        <Button disabled={running} onClick={() => void classify()}>
          {running ? 'Classifying…' : result ? 'Classify again' : 'Classify'}
        </Button>
      </div>
    </Card>
  );
}
