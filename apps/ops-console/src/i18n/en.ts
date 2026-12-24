import type { DatePreset } from '../lib/dateRange';
import type { AccountType } from '../features/ledger-accounts/api';

const number = new Intl.NumberFormat('en-US');

/** "1 posting", "2 postings". */
const count = (n: number, one: string, many: string) =>
  `${number.format(n)} ${n === 1 ? one : many}`;

/** Labels for the values of an API's list; a value not in it is shown as it is. */
type Labels = Record<string, string>;

/**
 * Every text of the console, in English. The shape is the type of the other languages
 * (Messages), so a text missing in one of them doesn't compile. Texts with a value in them are
 * functions: the word order differs between languages.
 */
export const en = {
  documentTitle: 'Dashboard · PayOps Ops Console',

  common: {
    loading: 'Loading',
    loadingText: 'Loading…',
    loadMore: 'Load more',
    refresh: 'Refresh',
    cancel: 'Cancel',
    delete: 'Delete',
    closeMessage: 'Close message',
    couldNotLoad: 'Could not load',
    couldNotLoadStats: (error: string) => `Could not load the statistics: ${error}`,
    notSent: 'Not sent',
    pageNotFound: 'Page not found',
  },

  errors: {
    /** The API's error texts are in English, so only the other languages change them. */
    translate: (text: string) => text,
  },

  layout: {
    product: 'Ops Console',
    sidebar: 'Sidebar',
    mainNavigation: 'Main',
    lightMode: 'Switch to light mode',
    darkMode: 'Switch to dark mode',
    home: 'Home',
    webhookEvents: 'Webhook Events',
    ledgerAccounts: 'Ledger Accounts',
    merchants: 'Merchants',
    transactions: 'Transactions',
    deadLetter: 'Dead Letter',
    copilot: 'AI Copilot',
    servicesHealth: 'Services Health',
  },

  filters: {
    title: 'Filters',
    all: 'All',
    apply: 'Apply',
    clear: 'Clear',
    dateRange: 'Date range',
    from: 'From',
    to: 'To',
    applyDates: 'Apply dates',
    presets: {
      today: 'Today',
      yesterday: 'Yesterday',
      '7d': 'Last 7 days',
      '30d': 'Last 30 days',
      month: 'This month',
      all: 'All time',
      custom: 'Custom range…',
    } satisfies Record<DatePreset, string>,
  },

  /** Names of fields, used by several pages. */
  fields: {
    provider: 'Provider',
    merchant: 'Merchant',
    merchantId: 'Merchant ID',
    merchantOrder: 'Merchant order',
    merchantOrderId: 'Merchant order ID',
    transaction: 'Transaction',
    transactionId: 'Transaction ID',
    providerTransactionId: 'Provider transaction ID',
    eventId: 'Event ID',
    messageId: 'Message ID',
    operation: 'Operation',
    status: 'Status',
    source: 'Source',
    currency: 'Currency',
    amount: 'Amount',
    type: 'Type',
    received: 'Received',
    recorded: 'Recorded',
    occurred: 'Occurred',
    created: 'Created',
    reason: 'Reason',
    attempts: 'Attempts',
    lastError: 'Last error',
  },

  // In English these are the API's own values.
  operations: {
    purchase: 'purchase',
    authorize: 'authorize',
    capture: 'capture',
    refund: 'refund',
    void: 'void',
    chargeback: 'chargeback',
  } as Labels,
  statuses: {
    pending: 'pending',
    succeeded: 'succeeded',
    failed: 'failed',
    requeued: 'requeued',
  } as Labels,
  sources: { provider: 'provider', manual: 'manual' } as Labels,

  chart: {
    showTable: 'Show as a table',
    day: 'Day',
    units: {
      events: {
        name: 'events',
        count: (n: number) => count(n, 'event', 'events'),
        none: 'No events on these dates.',
      },
      transactions: {
        name: 'transactions',
        count: (n: number) => count(n, 'transaction', 'transactions'),
        none: 'No transactions on these dates.',
      },
    },
  },

  home: {
    title: 'Welcome to PayOps',
    description: "Follow every payment event, from the provider's webhook to the ledger.",
    keyRates: 'Key Rates',
    perDay: 'Per Day',
    latestDays: (days: number) => `Latest ${days} days`,
    currentBalances: 'Current balances',
    allTime: 'All time',
    viewAll: 'View all',
    view: (title: string) => `View ${title}`,
    eventsPerDay: 'Webhook events per day',
    transactionsPerDay: 'Transactions per day',
    couldNotLoadChart: (error: string) => `Could not load the chart: ${error}`,
    successRate: 'Success rate',
    refundRate: 'Refund rate',
    chargebackRate: 'Chargeback rate',
    ofFinishedEvents: (part: string, total: string) => `${part} of ${total} finished events`,
    noFinishedEvents: 'No finished events',
    ofPayments: (part: string, total: string) => `${part} of ${total} payments`,
    noPayments: 'No payments',
  },

  webhooks: {
    title: 'Webhook Events',
    description: 'What payment providers sent us.',
    publishEvent: 'Publish Event',
    couldNotLoad: (error: string) => `Could not load the webhook events: ${error}`,
    none: 'No webhook events found for these dates and filters.',
    totalEvents: 'Total events',
    succeeded: 'Succeeded',
    failed: 'Failed',
    pending: 'Pending',
    ofEvents: (percent: string) => `${percent} of events`,

    back: '← Back to webhook events',
    receivedAt: (time: string) => `Received ${time}`,
    replay: 'Replay event',
    publishing: 'Publishing…',
    payment: 'Payment',
    event: 'Event',
    metadata: 'Metadata',
    noMetadata: 'None sent.',
    publishedAgain: 'Published again. The ledger processes it separately.',
    replayTitle: 'Replay this event?',
    replayMessage:
      'It will be published to the ledger again. If the ledger already processed it, nothing is posted twice.',
    replayConfirm: 'Replay',

    publishDescription:
      'For an event that the provider shows but never sent. Copy its values from there.',
    providerFormat: 'Letters, digits, _ and - only',
    eventIdHint: "The provider's own ID. With another one, a late delivery would count twice.",
    amountUsd: 'Amount (USD)',
    amountFormat: 'A number such as 150 or 150.50',
    amountInvalid: 'The amount must be a number such as 150 or 150.50.',
    occurredOptional: 'Occurred (optional)',
    occurredHint: 'In your time zone.',
    choose: 'Choose…',
    openStored: 'Open the stored event',
    publish: 'Publish event',
    storedAndPublished: 'Stored and published to the ledger.',
    storedOnly: 'Stored, but not published: this event moves no money.',
    publishTitle: 'Publish this event?',
    publishMessage: (event: {
      status: string;
      operation: string;
      amount: string;
      merchantId: string;
    }) =>
      `A ${event.status} ${event.operation} of ${event.amount} for ${event.merchantId}. If it moves money, the ledger records it, and that can't be undone.`,
    publishConfirm: 'Publish',
  },

  ledger: {
    debit: 'debit',
    credit: 'credit',
    accountNames: {
      provider_clearing: 'Provider clearing',
      merchant_payable: 'Merchant payable',
    } satisfies Record<AccountType, string> as Record<AccountType, string>,
    accounts: 'Accounts',
    clearingNote: 'Net: debit is owed to us',
    payableNote: 'Net: credit is what we owe',
    /**
     * Says what a balance means. A debit balance (positive) is money owed to us; a credit
     * balance (negative) is money we owe. The account decides who the other side is.
     */
    describeBalance: (type: AccountType, balanceMinor: number) => {
      if (balanceMinor === 0) {
        return 'Nothing is owed';
      }
      const other = type === 'provider_clearing' ? 'provider' : 'merchant';
      return balanceMinor > 0 ? `The ${other} owes us` : `We owe the ${other}`;
    },
    /**
     * Says what a posting did to its account. A debit (positive) moves the account towards
     * "owed to us", a credit (negative) towards "owed by us". The amount is never 0.
     */
    describePosting: (type: AccountType, amountMinor: number) =>
      type === 'provider_clearing'
        ? `The provider owes us ${amountMinor > 0 ? 'more' : 'less'}`
        : `We owe the merchant ${amountMinor > 0 ? 'less' : 'more'}`,
    postings: (n: number) => count(n, 'posting', 'postings'),

    merchantsTitle: 'Merchants',
    merchantsDescription:
      'The current balances of every merchant. The dates are when its accounts were created.',
    couldNotLoadMerchants: (error: string) => `Could not load the merchants: ${error}`,
    noMerchants: 'No merchants found for these dates and filters.',

    backToMerchants: '← Back to merchants',
    merchantDescription: "The merchant's balances and transactions.",
    currentBalances: 'Current balances',
    balancesHint: "All of the merchant's transactions, whatever the filters.",
    couldNotLoadBalances: (error: string) => `Could not load the balances: ${error}`,

    transactionsTitle: 'Transactions',
    transactionsDescription: 'The ledger transactions of every merchant, newest first.',
    couldNotLoadTransactions: (error: string) => `Could not load the transactions: ${error}`,
    noTransactions: 'No transactions found for these dates and filters.',
    purchases: 'Purchases',
    captures: 'Captures',
    refunds: 'Refunds',
    chargebacks: 'Chargebacks',

    back: '← Back',
    recordedAt: (time: string) => `Recorded ${time}`,
    whatChanged: 'What changed',
    balanced: (amount: string) => `✓ Balanced: debits and credits are both ${amount}`,
    notBalanced: (debits: string, credits: string) =>
      `Not balanced: ${debits} debit, ${credits} credit`,
  },

  deadLetters: {
    title: 'Dead Letter',
    description: 'Messages the ledger could not process, newest first.',
    couldNotLoad: (error: string) => `Could not load the dead letters: ${error}`,
    none: 'No dead letters found for these dates and filters.',
    totalMessages: 'Total messages',
    pending: 'Pending',
    pendingNote: 'Waiting for a decision',
    requeued: 'Requeued',
    requeuedNote: 'Sent back to the queue',
    requeuedAt: 'Requeued',
    failed: 'Failed',
    noMessageId: 'No message ID',

    back: '← Back to dead letters',
    failedAt: (time: string) => `Failed ${time}`,
    deleteMessage: 'Delete message',
    deleting: 'Deleting…',
    requeueMessage: 'Requeue message',
    sending: 'Sending…',
    failure: 'Failure',
    queue: 'Queue',
    notRecorded: 'Not recorded',
    notRequeued: 'No',
    body: 'Body',
    headers: 'Headers',
    requeuedMessage: 'Sent back to the queue. If it fails again, it returns as a new dead letter.',
    requeueTitle: 'Requeue this message?',
    requeueWarning:
      'It will be sent back to the queue for another try. Fix the cause first, or it will fail again. If the ledger already recorded it, nothing is posted twice.',
    requeueConfirm: 'Requeue',
    deleteTitle: 'Delete this message?',
    deletePendingWarning:
      "It can't be undone. This message was not processed, so the ledger may be missing its transaction.",
    deleteRequeuedWarning:
      "It can't be undone. Only this record is deleted: the message already went back to the queue.",
  },

  classification: {
    note: "Suggests the likely cause and next step from the reason, the attempts and a few checked fields of the body. It never sees the error message or the body's text, so check before acting.",
    likelyCause: 'Likely cause',
    suggestedAction: 'Suggested action',
    confidenceLabel: 'Confidence',
    why: 'Why',
    failed: (error: string) => `Couldn't classify it: ${error}`,
    classify: 'Classify',
    classifying: 'Classifying…',
    classifyAgain: 'Classify again',
    categories: {
      invalid_payload: 'Invalid payload',
      data_conflict: 'Data conflict',
      database_unavailable: 'Database unavailable',
      timeout: 'Timeout',
      code_bug: 'Bug in the worker',
      unknown: 'Unknown',
    },
    actions: {
      requeue: 'Requeue it',
      fix_then_requeue: 'Fix the cause, then requeue',
      discard: 'Delete it (it can never succeed)',
      investigate: 'Investigate',
    },
    confidence: { low: 'Low', medium: 'Medium', high: 'High' },
  },

  copilot: {
    title: 'AI Copilot',
    description: 'Ask anything. Conversations are saved; pick one on the left to continue it.',
    newChat: 'New chat',
    chat: 'Chat',
    notFound: "This conversation doesn't exist.",
    couldNotLoadMessages: (error: string) => `Couldn't load the messages: ${error}`,
    empty: 'Start a conversation: it is saved, and titled, with your first message.',
    you: 'You',
    assistant: 'Copilot',
    message: 'Message',
    placeholder: 'Enter sends, Shift+Enter starts a new line',
    send: 'Send',

    conversations: 'Conversations',
    noConversations: 'No conversations yet.',
    couldNotLoadConversations: (error: string) => `Couldn't load conversations: ${error}`,
    conversationTitle: 'Conversation title',
    rename: 'Rename',
    renameTitle: (title: string) => `Rename ${title}`,
    deleteTitle: (title: string) => `Delete ${title}`,
    deleteQuestion: 'Delete this conversation?',
    deleteWarning: (title: string) =>
      `"${title}" and all its messages will be deleted. This can't be undone.`,
  },

  health: {
    title: 'Services Health',
    description: (time: string) => `Each service and what it depends on. Checked ${time}.`,
    webhookApi: 'Webhook API',
    ledgerWorker: 'Ledger Worker',
    copilot: 'AI Copilot',
    healthy: 'Healthy',
    notReady: 'Not ready',
    unreachable: 'Unreachable',
    noAnswer: 'No answer, so the state of its dependencies is unknown.',
    up: 'up',
    down: 'down',
    dependencies: 'Dependencies',
    noDependencies: 'None',
  },
};

export type Messages = typeof en;
