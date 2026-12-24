import type { AccountType } from '../features/ledger-accounts/api';
import type { Messages } from './en';

const number = new Intl.NumberFormat('ar-EG-u-nu-latn');
const plurals = new Intl.PluralRules('ar');

interface NounForms {
  /** 1 and 2 are said by the word alone, without the number. */
  one: string;
  two: string;
  /** 3 to 10. */
  few: string;
  /** 11 to 99. */
  many: string;
  /** 0, and round hundreds. */
  other: string;
}

/** A number with its noun in the form Arabic uses for it: حدث واحد، حدثان، 3 أحداث، 11 حدثًا. */
function count(n: number, forms: NounForms): string {
  const rule = plurals.select(n);
  if (rule === 'one' || rule === 'two') {
    return forms[rule];
  }
  return `${number.format(n)} ${rule === 'zero' ? forms.other : forms[rule]}`;
}

/**
 * Keeps a text that may be in English (a title, an API's error) from mixing with the Arabic
 * around it: Unicode's "first strong isolate" marks, invisible.
 */
const isolate = (text: string) => `\u2068${text}\u2069`;

/** The error texts of the services, of axios and of the console's own requests. */
const errors: Record<string, string> = {
  // webhook-api and ledger-worker
  'Webhook event not found': 'حدث الدفع غير موجود',
  'An event with this provider and eventId is already stored':
    'يوجد حدث محفوظ بنفس مزود الدفع ومعرّف الحدث',
  'This event moves no money (only succeeded purchase, capture, refund and chargeback events with an amount are published), so there is nothing to replay':
    'هذا الحدث لا يحرّك أموالًا (تُرسل إلى السجل المالي فقط أحداث الشراء والتحصيل والاسترداد والاسترداد القسري الناجحة التي لها مبلغ)، لذلك لا يوجد ما تُعاد معالجته',
  'Dead letter not found': 'الرسالة الفاشلة غير موجودة',
  'This dead letter was already requeued': 'أُعيدت هذه الرسالة للمعالجة من قبل',
  'The body is not JSON, so the consumer would reject it again':
    'محتوى الرسالة ليس بصيغة JSON، لذلك ستُرفض مرة أخرى',
  'Ledger transaction not found': 'معاملة السجل المالي غير موجودة',
  'Invalid cursor': 'مؤشر الصفحة غير صالح',
  'Request timed out': 'انتهت مهلة الطلب',
  'Internal server error': 'حدث خطأ داخلي في الخدمة',
  // ai-copilot
  'Conversation not found.': 'المحادثة غير موجودة.',
  'The model did not answer in time.': 'لم يُجب النموذج في الوقت المحدد.',
  'The model is unavailable.': 'النموذج غير متاح.',
  'Invalid cursor.': 'مؤشر الصفحة غير صالح.',
  'Dead letter not found.': 'الرسالة الفاشلة غير موجودة.',
  'The ledger worker did not answer in time.': 'لم تُجب خدمة السجل المالي في الوقت المحدد.',
  'The ledger worker is unavailable.': 'خدمة السجل المالي غير متاحة.',
  "The model's answer was not a valid classification.": 'لم تكن إجابة النموذج تصنيفًا صالحًا.',
  // The console (lib/api.ts, features/copilot/api.ts) and axios
  'Something went wrong.': 'حدث خطأ ما.',
  'The answer was cut off. Please send the message again.':
    'انقطعت الإجابة. من فضلك أرسل الرسالة مرة أخرى.',
  "Couldn't reach the AI Copilot.": 'تعذّر الوصول إلى المساعد الذكي.',
  'Network Error': 'خطأ في الاتصال بالشبكة',
};

/** A text without a translation (e.g. a validation detail) stays in English: it still helps. */
function translateError(text: string): string {
  if (Object.hasOwn(errors, text)) {
    return errors[text];
  }
  if (/^timeout of \d+ms exceeded$/.test(text)) {
    return 'انتهت مهلة الطلب';
  }
  const status = /^Request failed with status code (\d+)$/.exec(text);
  return status ? `فشل الطلب برمز الحالة ${status[1]}` : text;
}

/** Every text of the console, in Arabic. */
export const ar: Messages = {
  documentTitle: 'لوحة التحكم · لوحة عمليات PayOps',

  common: {
    loading: 'جارٍ التحميل',
    loadingText: 'جارٍ التحميل…',
    loadMore: 'تحميل المزيد',
    refresh: 'تحديث',
    cancel: 'إلغاء',
    delete: 'حذف',
    closeMessage: 'إغلاق الرسالة',
    couldNotLoad: 'تعذّر التحميل',
    couldNotLoadStats: (error) => `تعذّر تحميل الإحصاءات: ${isolate(error)}`,
    notSent: 'لم يُرسل',
    pageNotFound: 'الصفحة غير موجودة',
  },

  errors: { translate: translateError },

  layout: {
    product: 'لوحة العمليات',
    sidebar: 'الشريط الجانبي',
    mainNavigation: 'القائمة الرئيسية',
    lightMode: 'التبديل إلى الوضع الفاتح',
    darkMode: 'التبديل إلى الوضع الداكن',
    home: 'الرئيسية',
    webhookEvents: 'أحداث الدفع',
    ledgerAccounts: 'الحسابات المالية',
    merchants: 'التجار',
    transactions: 'المعاملات',
    deadLetter: 'الرسائل الفاشلة',
    copilot: 'المساعد الذكي',
    servicesHealth: 'حالة الخدمات',
  },

  filters: {
    title: 'عوامل التصفية',
    all: 'الكل',
    apply: 'تطبيق',
    clear: 'مسح',
    dateRange: 'الفترة الزمنية',
    from: 'من',
    to: 'إلى',
    applyDates: 'تطبيق التواريخ',
    presets: {
      today: 'اليوم',
      yesterday: 'أمس',
      '7d': 'آخر 7 أيام',
      '30d': 'آخر 30 يومًا',
      month: 'هذا الشهر',
      all: 'كل الفترات',
      custom: 'فترة مخصصة…',
    },
  },

  fields: {
    provider: 'مزود الدفع',
    merchant: 'التاجر',
    merchantId: 'معرّف التاجر',
    merchantOrder: 'طلب التاجر',
    merchantOrderId: 'معرّف طلب التاجر',
    transaction: 'المعاملة',
    transactionId: 'معرّف المعاملة',
    providerTransactionId: 'معرّف المعاملة لدى المزود',
    eventId: 'معرّف الحدث',
    messageId: 'معرّف الرسالة',
    operation: 'العملية',
    status: 'الحالة',
    source: 'المصدر',
    currency: 'العملة',
    amount: 'المبلغ',
    type: 'نوع الحساب',
    received: 'وقت الاستلام',
    recorded: 'وقت التسجيل',
    occurred: 'وقت العملية',
    created: 'وقت الإنشاء',
    reason: 'السبب',
    attempts: 'المحاولات',
    lastError: 'آخر خطأ',
  },

  operations: {
    purchase: 'شراء',
    authorize: 'تفويض',
    capture: 'تحصيل',
    refund: 'استرداد',
    void: 'إلغاء التفويض',
    chargeback: 'استرداد قسري',
  },
  statuses: {
    pending: 'قيد الانتظار',
    succeeded: 'ناجح',
    failed: 'فاشل',
    requeued: 'أُعيدت للمعالجة',
  },
  sources: { provider: 'مزود الدفع', manual: 'يدوي' },

  chart: {
    showTable: 'عرض كجدول',
    day: 'اليوم',
    units: {
      events: {
        name: 'الأحداث',
        count: (n) =>
          count(n, {
            one: 'حدث واحد',
            two: 'حدثان',
            few: 'أحداث',
            many: 'حدثًا',
            other: 'حدث',
          }),
        none: 'لا توجد أحداث في هذه التواريخ.',
      },
      transactions: {
        name: 'المعاملات',
        count: (n) =>
          count(n, {
            one: 'معاملة واحدة',
            two: 'معاملتان',
            few: 'معاملات',
            many: 'معاملة',
            other: 'معاملة',
          }),
        none: 'لا توجد معاملات في هذه التواريخ.',
      },
    },
  },

  home: {
    title: 'مرحبًا بك في PayOps',
    description: 'تابع كل حدث دفع، من إشعار مزود الدفع إلى تسجيله في السجل المالي.',
    keyRates: 'المؤشرات الرئيسية',
    perDay: 'النشاط اليومي',
    latestDays: (days) => `آخر ${days} يومًا`,
    currentBalances: 'الأرصدة الحالية',
    allTime: 'كل الفترات',
    viewAll: 'عرض الكل',
    view: (title) => `عرض ${title}`,
    eventsPerDay: 'أحداث الدفع يوميًا',
    transactionsPerDay: 'المعاملات يوميًا',
    couldNotLoadChart: (error) => `تعذّر تحميل الرسم البياني: ${isolate(error)}`,
    successRate: 'نسبة نجاح المدفوعات',
    refundRate: 'نسبة الاسترداد',
    chargebackRate: 'نسبة الاسترداد القسري',
    ofFinishedEvents: (part, total) => `${part} من إجمالي الأحداث المكتملة (${total})`,
    noFinishedEvents: 'لا توجد أحداث مكتملة',
    ofPayments: (part, total) => `${part} من إجمالي المدفوعات (${total})`,
    noPayments: 'لا توجد مدفوعات',
  },

  webhooks: {
    title: 'أحداث الدفع',
    description: 'الإشعارات (webhooks) التي أرسلها إلينا مزودو الدفع.',
    publishEvent: 'إضافة حدث يدويًا',
    couldNotLoad: (error) => `تعذّر تحميل أحداث الدفع: ${isolate(error)}`,
    none: 'لا توجد أحداث دفع لهذه التواريخ وعوامل التصفية.',
    totalEvents: 'إجمالي الأحداث',
    succeeded: 'الناجحة',
    failed: 'الفاشلة',
    pending: 'قيد الانتظار',
    ofEvents: (percent) => `${percent} من الأحداث`,

    back: '→ العودة إلى أحداث الدفع',
    receivedAt: (time) => `وقت الاستلام: ${time}`,
    replay: 'إعادة معالجة الحدث',
    publishing: 'جارٍ الإرسال…',
    payment: 'بيانات الدفع',
    event: 'بيانات الحدث',
    metadata: 'بيانات إضافية',
    noMetadata: 'لم تُرسل بيانات إضافية.',
    publishedAgain: 'أُرسل الحدث إلى السجل المالي مرة أخرى، وستظهر نتيجة معالجته هناك.',
    replayTitle: 'هل تريد إعادة معالجة هذا الحدث؟',
    replayMessage:
      'سيُرسل الحدث إلى السجل المالي مرة أخرى. إذا كان السجل المالي قد عالجه من قبل، فلن يُسجَّل أي شيء مرتين.',
    replayConfirm: 'إعادة المعالجة',

    publishDescription: 'لحدث يظهر لدى مزود الدفع لكنه لم يُرسل إلينا. انسخ قيمه من هناك.',
    providerFormat: 'حروف لاتينية وأرقام و _ و - فقط',
    eventIdHint: 'المعرّف الخاص بمزود الدفع. إذا استخدمت غيره، فسيُحسب الحدث مرتين إن وصل متأخرًا.',
    amountUsd: 'المبلغ (USD)',
    amountFormat: 'رقم مثل 150 أو 150.50',
    amountInvalid: 'يجب أن يكون المبلغ رقمًا مثل 150 أو 150.50.',
    occurredOptional: 'وقت العملية (اختياري)',
    occurredHint: 'حسب منطقتك الزمنية.',
    choose: 'اختر…',
    openStored: 'فتح الحدث المحفوظ',
    publish: 'إضافة الحدث',
    storedAndPublished: 'حُفظ الحدث وأُرسل إلى السجل المالي.',
    storedOnly: 'حُفظ الحدث ولم يُرسل إلى السجل المالي، لأنه لا يحرّك أموالًا.',
    publishTitle: 'هل تريد إضافة هذا الحدث؟',
    publishMessage: ({ status, operation, amount, merchantId }) =>
      `العملية: ${operation}، الحالة: ${status}، المبلغ: ${isolate(amount)}، التاجر: ${isolate(merchantId)}. إذا كان الحدث يحرّك أموالًا، فسيسجله السجل المالي، ولا يمكن التراجع عن ذلك.`,
    publishConfirm: 'إضافة',
  },

  ledger: {
    debit: 'مدين',
    credit: 'دائن',
    accountNames: {
      provider_clearing: 'مستحق من مزود الدفع',
      merchant_payable: 'مستحق للتاجر',
    },
    accounts: 'الحسابات',
    clearingNote: 'الصافي: المدين مستحق لنا',
    payableNote: 'الصافي: الدائن مستحق علينا',
    describeBalance: (type: AccountType, balanceMinor) => {
      if (balanceMinor === 0) {
        return 'لا توجد مستحقات';
      }
      const other = type === 'provider_clearing' ? 'مزود الدفع' : 'التاجر';
      return balanceMinor > 0 ? `مستحق لنا على ${other}` : `مستحق علينا لصالح ${other}`;
    },
    describePosting: (type, amountMinor) =>
      type === 'provider_clearing'
        ? `${amountMinor > 0 ? 'زاد' : 'قلّ'} المستحق لنا على مزود الدفع`
        : `${amountMinor > 0 ? 'قلّ' : 'زاد'} المستحق علينا لصالح التاجر`,
    postings: (n) =>
      count(n, { one: 'قيد واحد', two: 'قيدان', few: 'قيود', many: 'قيدًا', other: 'قيد' }),

    merchantsTitle: 'التجار',
    merchantsDescription: 'الأرصدة الحالية لكل تاجر. التواريخ هي تواريخ إنشاء حساباته.',
    couldNotLoadMerchants: (error) => `تعذّر تحميل التجار: ${isolate(error)}`,
    noMerchants: 'لا يوجد تجار لهذه التواريخ وعوامل التصفية.',

    backToMerchants: '→ العودة إلى التجار',
    merchantDescription: 'أرصدة التاجر ومعاملاته.',
    currentBalances: 'الأرصدة الحالية',
    balancesHint: 'تشمل كل معاملات التاجر، أيًا كانت عوامل التصفية.',
    couldNotLoadBalances: (error) => `تعذّر تحميل الأرصدة: ${isolate(error)}`,

    transactionsTitle: 'المعاملات',
    transactionsDescription: 'معاملات السجل المالي لكل التجار، الأحدث أولًا.',
    couldNotLoadTransactions: (error) => `تعذّر تحميل المعاملات: ${isolate(error)}`,
    noTransactions: 'لا توجد معاملات لهذه التواريخ وعوامل التصفية.',
    purchases: 'عمليات الشراء',
    captures: 'عمليات التحصيل',
    refunds: 'عمليات الاسترداد',
    chargebacks: 'عمليات الاسترداد القسري',

    back: '→ العودة',
    recordedAt: (time) => `وقت التسجيل: ${time}`,
    whatChanged: 'ما الذي تغيّر',
    balanced: (amount) => `✓ متوازنة: إجمالي المدين يساوي إجمالي الدائن: ${isolate(amount)}`,
    notBalanced: (debits, credits) =>
      `غير متوازنة: المدين ${isolate(debits)}، الدائن ${isolate(credits)}`,
  },

  deadLetters: {
    title: 'الرسائل الفاشلة',
    description: 'الرسائل التي لم يتمكن السجل المالي من معالجتها، الأحدث أولًا.',
    couldNotLoad: (error) => `تعذّر تحميل الرسائل الفاشلة: ${isolate(error)}`,
    none: 'لا توجد رسائل فاشلة لهذه التواريخ وعوامل التصفية.',
    totalMessages: 'إجمالي الرسائل',
    pending: 'قيد الانتظار',
    pendingNote: 'في انتظار قرار',
    requeued: 'أُعيدت للمعالجة',
    requeuedNote: 'أُرسلت لمحاولة جديدة',
    requeuedAt: 'وقت الإعادة',
    failed: 'وقت الفشل',
    noMessageId: 'بدون معرّف رسالة',

    back: '→ العودة إلى الرسائل الفاشلة',
    failedAt: (time) => `وقت الفشل: ${time}`,
    deleteMessage: 'حذف الرسالة',
    deleting: 'جارٍ الحذف…',
    requeueMessage: 'إعادة الرسالة للمعالجة',
    sending: 'جارٍ الإرسال…',
    failure: 'تفاصيل الفشل',
    queue: 'قائمة المعالجة (Queue)',
    notRecorded: 'غير مسجل',
    notRequeued: 'لم تُعَد',
    body: 'محتوى الرسالة',
    headers: 'بيانات الترويسة (Headers)',
    requeuedMessage: 'أُعيدت الرسالة للمعالجة. إذا فشلت مجددًا، فستظهر كرسالة فاشلة جديدة.',
    requeueTitle: 'هل تريد إعادة هذه الرسالة للمعالجة؟',
    requeueWarning:
      'ستُعالج الرسالة مرة أخرى. أصلح السبب أولًا، وإلا فستفشل مجددًا. إذا كان السجل المالي قد سجلها من قبل، فلن يُسجَّل أي شيء مرتين.',
    requeueConfirm: 'إعادة للمعالجة',
    deleteTitle: 'هل تريد حذف هذه الرسالة؟',
    deletePendingWarning:
      'لا يمكن التراجع عن ذلك. لم تُعالج هذه الرسالة، لذلك قد تكون معاملتها ناقصة في السجل المالي.',
    deleteRequeuedWarning:
      'لا يمكن التراجع عن ذلك. سيُحذف هذا السجل فقط: الرسالة نفسها أُعيدت للمعالجة بالفعل.',
  },

  classification: {
    note: 'يقترح السبب المرجّح والخطوة التالية بناءً على سبب الفشل وعدد المحاولات وبعض الحقول المتحقق منها في محتوى الرسالة. لا يرى نص الخطأ ولا نص الرسالة، لذلك تحقق قبل اتخاذ أي إجراء.',
    likelyCause: 'السبب المرجّح',
    suggestedAction: 'الإجراء المقترح',
    confidenceLabel: 'درجة الثقة',
    why: 'التفسير',
    failed: (error) => `تعذّر التصنيف: ${isolate(error)}`,
    classify: 'تصنيف',
    classifying: 'جارٍ التصنيف…',
    classifyAgain: 'إعادة التصنيف',
    categories: {
      invalid_payload: 'محتوى الرسالة غير صالح',
      data_conflict: 'تعارض في البيانات',
      database_unavailable: 'قاعدة البيانات غير متاحة',
      timeout: 'انتهاء المهلة',
      code_bug: 'خطأ برمجي في الخدمة',
      unknown: 'غير معروف',
    },
    actions: {
      requeue: 'أعدها للمعالجة',
      fix_then_requeue: 'أصلح السبب، ثم أعدها للمعالجة',
      discard: 'احذفها (لا يمكن أن تنجح أبدًا)',
      investigate: 'تحقّق من السبب',
    },
    confidence: { low: 'منخفضة', medium: 'متوسطة', high: 'عالية' },
  },

  copilot: {
    title: 'المساعد الذكي',
    description: 'اسأل عن أي شيء. تُحفظ المحادثات؛ اختر واحدة من القائمة على اليمين لمتابعتها.',
    newChat: 'محادثة جديدة',
    chat: 'المحادثة',
    notFound: 'هذه المحادثة غير موجودة.',
    couldNotLoadMessages: (error) => `تعذّر تحميل الرسائل: ${isolate(error)}`,
    empty: 'ابدأ محادثة: تُحفظ ويُنشأ لها عنوان مع أول رسالة ترسلها.',
    you: 'أنت',
    assistant: 'المساعد',
    message: 'الرسالة',
    placeholder: 'اضغط Enter للإرسال، و Shift+Enter لسطر جديد',
    send: 'إرسال',

    conversations: 'المحادثات',
    noConversations: 'لا توجد محادثات بعد.',
    couldNotLoadConversations: (error) => `تعذّر تحميل المحادثات: ${isolate(error)}`,
    conversationTitle: 'عنوان المحادثة',
    rename: 'إعادة تسمية',
    renameTitle: (title) => `إعادة تسمية ${isolate(title)}`,
    deleteTitle: (title) => `حذف ${isolate(title)}`,
    deleteQuestion: 'هل تريد حذف هذه المحادثة؟',
    deleteWarning: (title) =>
      `ستُحذف المحادثة «${isolate(title)}» وكل رسائلها. لا يمكن التراجع عن ذلك.`,
  },

  health: {
    title: 'حالة الخدمات',
    description: (time) => `كل خدمة والأنظمة التي تعتمد عليها. آخر فحص: ${time}.`,
    webhookApi: 'استقبال أحداث الدفع (Webhook API)',
    ledgerWorker: 'السجل المالي (Ledger Worker)',
    copilot: 'المساعد الذكي',
    healthy: 'سليمة',
    notReady: 'غير جاهزة',
    unreachable: 'يتعذّر الوصول إليها',
    noAnswer: 'لا توجد استجابة، لذلك حالة الأنظمة التي تعتمد عليها غير معروفة.',
    up: 'يعمل',
    down: 'متوقف',
    dependencies: 'الأنظمة المرتبطة',
    noDependencies: 'لا يوجد',
  },
};
