import { expect, it } from 'vitest';
import { getTextDirection } from '../textDirection';

it.each([
  ['How long do refunds take?', 'ltr'],
  ['كم يستغرق الاسترداد؟', 'rtl'],
  ['PayOps هي منصة لعمليات الدفع', 'rtl'], // starts with a Latin name
  ['The word استرداد means refund, as in "refund the customer".', 'ltr'],
  ['استخدم الأمر:\n```sql\nSELECT * FROM ledger_transactions WHERE id = 1\n```', 'rtl'],
  ['شغّل:\n```sql\nSELECT * FROM ledger_transactions', 'rtl'], // the block is still streaming
  ['الحقل `providerTransactionId` مطلوب', 'rtl'],
  ['12345', undefined],
  ['', undefined],
])('shows "%s" %s', (text, expected) => {
  expect(getTextDirection(text)).toBe(expected);
});
