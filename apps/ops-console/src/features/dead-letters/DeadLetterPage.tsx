import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router';
import { Button } from '../../components/ui/Button';
import { Card, Field } from '../../components/ui/Card';
import cardStyles from '../../components/ui/Card.module.css';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { Spinner } from '../../components/ui/Spinner';
import { Toast } from '../../components/ui/Toast';
import { getErrorMessage } from '../../lib/api';
import { formatDateTime } from '../../lib/format';
import { deleteDeadLetter, getDeadLetter, requeueDeadLetter, type DeadLetterDetail } from './api';
import styles from './deadLetters.module.css';
import { DeadLetterClassificationCard } from './DeadLetterClassificationCard';
import { DeadLetterStatusBadge } from './DeadLetterStatusBadge';

/**
 * The page of one dead letter, at /dashboard/ledger-accounts/dead-letter/:id: why it failed,
 * the message itself, the AI Copilot's classification, requeue and delete.
 */
export function DeadLetterPage() {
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
      setMessage('Sent back to the queue. If it fails again, it returns as a new dead letter.');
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
        ← Back to dead letters
      </Link>

      {!letter && !error && <Spinner />}

      {letter && (
        <>
          <header className={`${cardStyles.card} ${cardStyles.summary} ${styles[letter.status]}`}>
            <div>
              <DeadLetterStatusBadge status={letter.status} />
              <h1 className={styles.heading}>{letter.messageId ?? 'No message ID'}</h1>
              <p>Failed {formatDateTime(letter.deadLetteredAt)}</p>
            </div>
            <div className={styles.actions}>
              <Button disabled={running !== null} onClick={() => setConfirming('delete')}>
                {running === 'delete' ? 'Deleting…' : 'Delete message'}
              </Button>
              {letter.status === 'pending' && (
                <Button
                  variant="primary"
                  disabled={running !== null}
                  onClick={() => setConfirming('requeue')}
                >
                  {running === 'requeue' ? 'Sending…' : 'Requeue message'}
                </Button>
              )}
            </div>
          </header>

          <div className={cardStyles.grid}>
            <Card icon="inbox" title="Failure" wide>
              <dl className={cardStyles.fields}>
                <Field label="Last error" value={letter.lastError ?? 'Not recorded'} />
                <Field label="Reason" value={letter.reason} />
                <Field label="Attempts" value={String(letter.attempts ?? 'Not recorded')} />
                <Field label="Queue" value={letter.sourceQueue} />
                <Field
                  label="Requeued"
                  value={letter.requeuedAt ? formatDateTime(letter.requeuedAt) : 'No'}
                />
              </dl>
            </Card>

            {/* key: a fresh card (no old result) if the page moves to another dead letter. */}
            <DeadLetterClassificationCard key={letter.id} id={letter.id} />

            <Card icon="code" title="Body" wide>
              <pre className={cardStyles.code}>{formatBody(letter.body)}</pre>
            </Card>

            <Card icon="code" title="Headers" wide>
              <pre className={cardStyles.code}>{JSON.stringify(letter.headers, null, 2)}</pre>
            </Card>
          </div>
        </>
      )}

      {message && <Toast kind="success" message={message} onClose={() => setMessage(null)} />}

      {confirming === 'requeue' && letter && (
        <ConfirmDialog
          title="Requeue this message?"
          message="It will be sent back to the queue for another try. Fix the cause first, or it will fail again. If the ledger already recorded it, nothing is posted twice."
          confirmLabel="Requeue"
          onConfirm={() => void handleRequeue(letter)}
          onClose={() => setConfirming(null)}
        />
      )}

      {confirming === 'delete' && letter && (
        <ConfirmDialog
          title="Delete this message?"
          message={
            letter.status === 'pending'
              ? "It can't be undone. This message was not processed, so the ledger may be missing its transaction."
              : "It can't be undone. Only this record is deleted: the message already went back to the queue."
          }
          confirmLabel="Delete"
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
