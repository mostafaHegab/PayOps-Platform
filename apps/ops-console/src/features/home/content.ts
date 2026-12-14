// Static copy for the landing page. Kept out of the components so the text can change
// without touching layout, and so it's one place to check against what the platform does.

import type { IconName } from '../../components/icons';

export interface Capability {
  icon: IconName;
  title: string;
  description: string;
  /** Not built in the platform yet (README "Status"). */
  planned?: boolean;
}

export interface FlowStep {
  title: string;
  description: string;
}

export interface Principle {
  title: string;
  description: string;
}

export const capabilities: Capability[] = [
  {
    icon: 'inbox',
    title: 'Webhook events',
    description:
      'Every payment-provider webhook the platform received: its signature check, whether it was a duplicate, and where it is in processing.',
  },
  {
    icon: 'replay',
    title: 'Replay',
    description:
      'Send a stored event through the pipeline again after a fix. Processing is idempotent, so a replay never posts money twice.',
  },
  {
    icon: 'ledger',
    title: 'Ledger and balances',
    description:
      'Double-entry ledger transactions and merchant balances derived from their postings, never edited by hand.',
  },
  {
    icon: 'alert',
    title: 'Dead letters',
    description:
      'Messages that failed after every retry, with the reason. Fix the cause, then requeue them.',
  },
  {
    icon: 'spark',
    title: 'AI Copilot',
    description:
      'Ask policy questions with cited answers, investigate failures, and approve its suggested actions before anything runs.',
    planned: true,
  },
];

export const flow: FlowStep[] = [
  {
    title: 'Provider sends a webhook',
    description: 'A payment provider reports a purchase, refund or authorization.',
  },
  {
    title: 'Webhook API verifies it',
    description:
      'Checks the HMAC signature, stores the raw event once per provider and event id, and publishes it.',
  },
  {
    title: 'Ledger worker posts it',
    description:
      'Consumes the event from RabbitMQ and records balanced double-entry postings, retrying or dead-lettering on failure.',
  },
  {
    title: 'You see it here',
    description: 'Follow the event, the money movement and any failure in one place.',
  },
];

export const principles: Principle[] = [
  {
    title: 'Money in minor units',
    description:
      'Amounts are integers (cents, halalas) with an explicit currency. No floating point.',
  },
  {
    title: 'Append-only ledger',
    description:
      "Postings are never updated or deleted, and every transaction's postings sum to zero.",
  },
  {
    title: 'At-least-once, processed once',
    description: 'Duplicate deliveries are detected by provider and event id, so retries are safe.',
  },
];
