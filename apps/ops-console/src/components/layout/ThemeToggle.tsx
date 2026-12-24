import { useLayoutEffect, useState } from 'react';
import { useI18n } from '../../i18n';
import styles from './Header.module.css';

type Theme = 'light' | 'dark';

const STORAGE_KEY = 'theme';

/** The user's last choice, or the system's setting if they never chose. */
function getInitialTheme(): Theme {
  const saved = localStorage.getItem(STORAGE_KEY);
  if (saved === 'light' || saved === 'dark') {
    return saved;
  }
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

/** The button that switches between light and dark mode. */
export function ThemeToggle() {
  const { t } = useI18n();
  const [theme, setTheme] = useState<Theme>(getInitialTheme);
  const otherTheme = theme === 'dark' ? 'light' : 'dark';
  const label = otherTheme === 'dark' ? t.layout.darkMode : t.layout.lightMode;

  // <html data-theme="..."> is what index.css picks the colours by. A layout effect runs
  // before the browser paints, so the first frame already has the right colours.
  useLayoutEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);

  function handleClick() {
    setTheme(otherTheme);
    localStorage.setItem(STORAGE_KEY, otherTheme);
  }

  return (
    <button
      type="button"
      className={styles.iconButton}
      aria-label={label}
      title={label}
      onClick={handleClick}
    >
      <svg
        width="22"
        height="22"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        {theme === 'dark' ? (
          // Sun
          <path d="M16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0zM12 3v1M12 20v1M3 12h1M20 12h1M5.6 5.6l.7.7M17.7 17.7l.7.7M5.6 18.4l.7-.7M17.7 6.3l.7-.7" />
        ) : (
          // Moon
          <path d="M20 14.5A8.5 8.5 0 1 1 9.5 4a7 7 0 0 0 10.5 10.5z" />
        )}
      </svg>
    </button>
  );
}
