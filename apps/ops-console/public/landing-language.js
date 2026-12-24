// Sets the landing page's language and direction before it is drawn, as theme.js does for the
// colours (and is a plain script in the <head> for the same reasons). landing.js then puts in
// the texts. The same rule and storage key as the dashboard (src/i18n/language.ts): the saved
// choice, or the browser's language.
const savedLanguage = localStorage.getItem('language');
const arabic =
  savedLanguage === 'ar' ||
  (savedLanguage !== 'en' && navigator.language.toLowerCase().startsWith('ar'));
if (arabic) {
  document.documentElement.lang = 'ar';
  document.documentElement.dir = 'rtl';
  // Hides the English until landing.js has replaced it (landing.css).
  document.documentElement.dataset.translating = '';
}
