import { useState } from 'react';
import { Button } from '../../components/ui/Button';
import { Card, Field } from '../../components/ui/Card';
import cardStyles from '../../components/ui/Card.module.css';
import { Spinner } from '../../components/ui/Spinner';
import { useI18n } from '../../i18n';
import { getErrorMessage } from '../../lib/api';
import { getTextDirection } from '../../lib/textDirection';
import { classifyDeadLetter, type DeadLetterClassification } from './api';
import styles from './deadLetters.module.css';

/**
 * The AI Copilot's classification of a dead letter, on request: a paid model call, so it
 * isn't made until the user asks. A suggestion: requeuing or deleting stays the user's
 * decision, with the page's own buttons. The summary is in the language it was asked for in;
 * switching languages doesn't translate it (that would be another paid call).
 */
export function DeadLetterClassificationCard({ id }: { id: string }) {
  const { t } = useI18n();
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
    <Card icon="chat" title={t.copilot.title} wide>
      <p className={styles.note}>{t.classification.note}</p>
      {result && (
        <dl className={cardStyles.fields}>
          <Field
            label={t.classification.likelyCause}
            value={t.classification.categories[result.category]}
          />
          <Field
            label={t.classification.suggestedAction}
            value={t.classification.actions[result.action]}
          />
          <Field
            label={t.classification.confidenceLabel}
            value={t.classification.confidence[result.confidence]}
          />
          <Field
            label={t.classification.why}
            value={<span dir={getTextDirection(result.summary)}>{result.summary}</span>}
          />
        </dl>
      )}
      {running && <Spinner />}
      {error && (
        <p className={styles.note} role="alert">
          {t.classification.failed(error)}
        </p>
      )}
      <div className={styles.actions}>
        <Button disabled={running} onClick={() => void classify()}>
          {running
            ? t.classification.classifying
            : result
              ? t.classification.classifyAgain
              : t.classification.classify}
        </Button>
      </div>
    </Card>
  );
}
