// The landing page's script. Without it the page still works, in English and the system's theme.
import { ar } from './ar.js';

document.getElementById('copyright-year').textContent = String(new Date().getFullYear());

const root = document.documentElement;
const themeButton = document.getElementById('theme-toggle');
const languageButton = document.getElementById('language-toggle');

// ---- Language ------------------------------------------------------------------------------
// Same storage key as the dashboard (src/i18n/language.ts), so a choice applies to both pages.

// Every translated text: how to write it, its name in ar.js, and its English from the HTML.
const texts = [
  ...[...document.querySelectorAll('[data-i18n]')].map((element) => ({
    write: (text) => (element.textContent = text),
    name: element.dataset.i18n,
    english: element.textContent,
  })),
  ...[...document.querySelectorAll('[data-i18n-label]')].map((element) => ({
    write: (text) => element.setAttribute('aria-label', text),
    name: element.dataset.i18nLabel,
    english: element.getAttribute('aria-label'),
  })),
  ...[...document.querySelectorAll('[data-i18n-content]')].map((element) => ({
    write: (text) => element.setAttribute('content', text),
    name: element.dataset.i18nContent,
    english: element.getAttribute('content'),
  })),
];

function setLanguage(language) {
  root.lang = language;
  root.dir = language === 'ar' ? 'rtl' : 'ltr';
  for (const { write, name, english } of texts) {
    write(language === 'ar' ? ar[name] : english);
  }
  // The button names the other language, in that language.
  languageButton.textContent = language === 'ar' ? 'English' : 'العربية';
  languageButton.lang = language === 'ar' ? 'en' : 'ar';
  labelThemeButton();
}

languageButton.addEventListener('click', () => {
  const language = root.lang === 'ar' ? 'en' : 'ar';
  setLanguage(language);
  localStorage.setItem('language', language);
});

// ---- Light and dark ------------------------------------------------------------------------
// Same storage key and data-theme attribute as the dashboard
// (src/components/layout/ThemeToggle.tsx), so a choice made on one page applies to both.

function labelThemeButton() {
  const other = root.dataset.theme === 'dark' ? 'light' : 'dark';
  const label = root.lang === 'ar' ? ar[`theme.${other}`] : `Switch to ${other} mode`;
  themeButton.setAttribute('aria-label', label);
  themeButton.title = label;
}

function setTheme(theme) {
  root.dataset.theme = theme;
  labelThemeButton();
}

themeButton.addEventListener('click', () => {
  const theme = root.dataset.theme === 'dark' ? 'light' : 'dark';
  setTheme(theme);
  localStorage.setItem('theme', theme);
});

// ---- Start ---------------------------------------------------------------------------------

// public/theme.js has already applied a saved choice; without one, start from the system's.
const systemTheme = window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
setTheme(root.dataset.theme ?? systemTheme);
setLanguage(root.lang); // chosen by public/landing-language.js
delete root.dataset.translating;
// Hidden in the HTML, because they do nothing without this script.
themeButton.hidden = false;
languageButton.hidden = false;
