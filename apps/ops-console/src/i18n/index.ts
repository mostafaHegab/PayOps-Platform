import { useSyncExternalStore } from 'react';
import { createFormatters, type Formatters } from '../lib/format';
import { ar } from './ar';
import { en, type Messages } from './en';
import { getLanguage, subscribe, type Language } from './language';

export interface I18n extends Formatters {
  language: Language;
  /** The page direction: Arabic is written from right to left. */
  dir: 'ltr' | 'rtl';
  /** Every text of the console, by feature. */
  t: Messages;
}

// Built once, so a component gets the same object until the language changes.
const languages: Record<Language, I18n> = {
  en: { language: 'en', dir: 'ltr', t: en, ...createFormatters('en-US') },
  // nu-latn: the digits 0-9 instead of ٠-٩, so amounts and dates match the IDs, the JSON
  // bodies and the provider's own screens.
  ar: { language: 'ar', dir: 'rtl', t: ar, ...createFormatters('ar-EG-u-nu-latn') },
};

/** The texts and formatters of the current language. The component renders again when it changes. */
export function useI18n(): I18n {
  return languages[useSyncExternalStore(subscribe, getLanguage)];
}

/** The same texts for code that isn't a component. It isn't told about a change. */
export function getMessages(): Messages {
  return languages[getLanguage()].t;
}
