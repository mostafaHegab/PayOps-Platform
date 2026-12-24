/** The languages of the console. */
export type Language = 'en' | 'ar';

const STORAGE_KEY = 'language';

/** The user's last choice, or the browser's language if they never chose. */
function getInitialLanguage(): Language {
  const saved = localStorage.getItem(STORAGE_KEY);
  if (saved === 'en' || saved === 'ar') {
    return saved;
  }
  return navigator.language.toLowerCase().startsWith('ar') ? 'ar' : 'en';
}

// Kept in a module, not in React state: code outside components (requests, error messages)
// reads it too. Components read it through useI18n, which renders them again on a change.
let current = getInitialLanguage();
const listeners = new Set<() => void>();

export function getLanguage(): Language {
  return current;
}

/** Switches the console's language, and remembers it for the next visit. */
export function setLanguage(language: Language): void {
  current = language;
  localStorage.setItem(STORAGE_KEY, language);
  listeners.forEach((listener) => listener());
}

/** For useSyncExternalStore: calls the listener on every change, until unsubscribed. */
export function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
