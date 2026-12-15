// Applies the saved light/dark choice before the page is drawn, so it never appears in the
// wrong colours first. Loaded in the <head> of both pages as a plain script: a module would
// run too late. A separate file, because the Content Security Policy blocks inline scripts.
// The choice is saved by the dashboard (ThemeToggle.tsx) and the landing page (landing.js).
const savedTheme = localStorage.getItem('theme');
if (savedTheme === 'light' || savedTheme === 'dark') {
  document.documentElement.dataset.theme = savedTheme;
}
