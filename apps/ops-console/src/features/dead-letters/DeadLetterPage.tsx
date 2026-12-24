import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router';
import { Button } from '../../components/ui/Button';
import { Card, Field } from '../../components/ui/Card';
import cardStyles from '../../components/ui/Card.module.css';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { Spinner } from '../../components/ui/Spinner';
import { Toast } from '../../components/ui/Toast';
import { useI18n } from '../../i18n';
import { getErrorMessage } from '../../lib/api';
import { deleteDeadLetter, getDeadLetter, requeueDeadLetter, type DeadLetterDetail } from './api';
import styles from './deadLetters.module.css';
import { DeadLetterClassificationCard } from './DeadLetterClassificationCard';
import { DeadLetterStatusBadge } from './DeadLetterStatusBadge';

/**
 * The page of one dead letter, at /dashboard/ledger-accounts/dead-letter/:id: why it failed,
 * the message itself, the AI Copilot's classification, requeue and delete.
 */
export function DeadLetterPage() {
  const { t, formatDateTime } = useI18n();
  // The :id part of the URL. The route always has one; '' only satisfies TypeScript.
  const { id = '' } = useParams();
  // Set by the link in the table; null when the page was opened from its URL.
  const state = useLocation().state as { search?: string } | null;
  const listUrl = `/ledger-accounts/dead-letter${state?.search ?? ''}`;
  const navigate = useNavigate();
  const [letter, setLetter] = useState<DeadLetterDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  // Which dialog is open, and which request is running.
  const [confirming, setConfirming] = useState<'requeue' | 'delete' | null>(null);
  const [running, setRunning] = useState<'requeue' | 'delete' | null>(null);

  useEffect(() => {
    getDeadLetter(id)
      .then(setLetter)
      .catch((err: unknown) => setError(getErrorMessage(err)));
  }, [id]);

  async function handleRequeue(current: DeadLetterDetail) {
    setRunning('requeue');
    setError(null);
    try {
      await requeueDeadLetter(id);
      // Shown without loading it again: the browser's time is close enough to the server's.
      setLetter({ ...current, status: 'requeued', requeuedAt: new Date().toISOString() });
      setMessage(t.deadLetters.requeuedMessage);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setRunning(null);
    }
  }

  async function handleDelete() {
    setRunning('delete');
    setError(null);
    setMessage(null);
    try {
      await deleteDeadLetter(id);
      // This page no longer exists. replace: Back doesn't return to it.
      await navigate(listUrl, { replace: true });
    } catch (err) {
      setError(getErrorMessage(err));
      setRunning(null);
    }
  }

  return (
    <>
      <Link className={cardStyles.back} to={listUrl}>
        {t.deadLetters.back}
      </Link>

      {!letter && !error && <Spinner />}

      {letter && (
        <>
          <header className={`${cardStyles.card} ${cardStyles.summary} ${styles[letter.status]}`}>
            <div>
              <DeadLetterStatusBadge status={letter.status} />
              <h1 className={styles.heading}>{letter.messageId ?? t.deadLetters.noMessageId}</h1>
              <p>{t.deadLetters.failedAt(formatDateTime(letter.deadLetteredAt))}</p>
            </div>
            <div className={styles.actions}>
              <Button disabled={running !== null} onClick={() => setConfirming('delete')}>
                {running === 'delete' ? t.deadLetters.deleting : t.deadLetters.deleteMessage}
              </Button>
              {letter.status === 'pending' && (
                <Button
                  variant="primary"
                  disabled={running !== null}
                  onClick={() => setConfirming('requeue')}
                >
                  {running === 'requeue' ? t.deadLetters.sending : t.deadLetters.requeueMessage}
                </Button>
              )}
            </div>
          </header>

          <div className={cardStyles.grid}>
            <Card icon="inbox" title={t.deadLetters.failure} wide>
              <dl className={cardStyles.fields}>
                <Field
                  label={t.fields.lastError}
                  value={letter.lastError ?? t.deadLetters.notRecorded}
                />
                <Field label={t.fields.reason} value={letter.reason} />
                <Field
                  label={t.fields.attempts}
                  value={String(letter.attempts ?? t.deadLetters.notRecorded)}
                />
                <Field label={t.deadLetters.queue} value={letter.sourceQueue} />
                <Field
                  label={t.deadLetters.requeuedAt}
                  value={
                    letter.requeuedAt
                      ? formatDateTime(letter.requeuedAt)
                      : t.deadLetters.notRequeued
                  }
                />
              </dl>
            </Card>

            {/* key: a fresh card (no old result) if the page moves to another dead letter. */}
            <DeadLetterClassificationCard key={letter.id} id={letter.id} />

            <Card icon="code" title={t.deadLetters.body} wide>
              <pre className={cardStyles.code}>{formatBody(letter.body)}</pre>
            </Card>

            <Card icon="code" title={t.deadLetters.headers} wide>
              <pre className={cardStyles.code}>{JSON.stringify(letter.headers, null, 2)}</pre>
            </Card>
          </div>
        </>
      )}

      {message && <Toast kind="success" message={message} onClose={() => setMessage(null)} />}

      {confirming === 'requeue' && letter && (
        <ConfirmDialog
          title={t.deadLetters.requeueTitle}
          message={t.deadLetters.requeueWarning}
          confirmLabel={t.deadLetters.requeueConfirm}
          onConfirm={() => void handleRequeue(letter)}
          onClose={() => setConfirming(null)}
        />
      )}

      {confirming === 'delete' && letter && (
        <ConfirmDialog
          title={t.deadLetters.deleteTitle}
          message={
            letter.status === 'pending'
              ? t.deadLetters.deletePendingWarning
              : t.deadLetters.deleteRequeuedWarning
          }
          confirmLabel={t.common.delete}
          danger
          onConfirm={() => void handleDelete()}
          onClose={() => setConfirming(null)}
        />
      )}

      {error && (
        // Closable only when the message is shown: otherwise the page would be left empty.
        <Toast kind="error" message={error} onClose={letter ? () => setError(null) : undefined} />
      )}
    </>
  );
}

/**
 * Adds line breaks to a JSON body, but only when that changes nothing else. JavaScript would
 * show 100.0 as 100, or round a huge number, and hide why the message failed.
 */
function formatBody(body: string): string {
  try {
    const value: unknown = JSON.parse(body);
    return JSON.stringify(value) === body ? JSON.stringify(value, null, 2) : body;
  } catch {
    return body; // not JSON
  }
}
