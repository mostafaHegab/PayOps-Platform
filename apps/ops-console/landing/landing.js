// The landing page's script. Without it the page still works, in the system's theme.
document.getElementById('copyright-year').textContent = String(new Date().getFullYear());

// The light/dark button. Same storage key and data-theme attribute as the dashboard
// (src/components/layout/ThemeToggle.tsx), so a choice made on one page applies to both.
const root = document.documentElement;
const themeButton = document.getElementById('theme-toggle');

function setTheme(theme) {
  root.dataset.theme = theme;
  const label = `Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`;
  themeButton.setAttribute('aria-label', label);
  themeButton.title = label;
}

// public/theme.js has already applied a saved choice; without one, start from the system's.
const systemTheme = window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
setTheme(root.dataset.theme ?? systemTheme);
themeButton.hidden = false; // hidden in the HTML, because it does nothing without this script

themeButton.addEventListener('click', () => {
  const theme = root.dataset.theme === 'dark' ? 'light' : 'dark';
  setTheme(theme);
  localStorage.setItem('theme', theme);
});
