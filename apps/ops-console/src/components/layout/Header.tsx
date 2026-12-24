import { useI18n } from '../../i18n';
import { Icon } from '../ui/Icon';
import styles from './Header.module.css';
import { LanguageToggle } from './LanguageToggle';
import { ThemeToggle } from './ThemeToggle';

interface HeaderProps {
  sidebarId: string;
  sidebarOpen: boolean;
  onToggleSidebar: () => void;
}

/**
 * The top bar: the button that shows or hides the sidebar, the app name, the
 * language switch and the light/dark switch.
 */
export function Header({ sidebarId, sidebarOpen, onToggleSidebar }: HeaderProps) {
  const { t } = useI18n();
  return (
    <header className={styles.header}>
      {/* The label stays the same; aria-expanded tells screen readers the current state. */}
      <button
        type="button"
        className={styles.iconButton}
        aria-label={t.layout.sidebar}
        aria-controls={sidebarId}
        aria-expanded={sidebarOpen}
        onClick={onToggleSidebar}
      >
        <svg
          width="22"
          height="22"
          viewBox="0 0 24 24"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          aria-hidden="true"
        >
          <path d="M4 6h16M4 12h16M4 18h16" />
        </svg>
      </button>
      <span className={styles.mark}>
        <Icon name="logo" />
      </span>
      <span className={styles.name}>
        PayOps <span className={styles.product}>{t.layout.product}</span>
      </span>
      <LanguageToggle />
      <ThemeToggle />
    </header>
  );
}
