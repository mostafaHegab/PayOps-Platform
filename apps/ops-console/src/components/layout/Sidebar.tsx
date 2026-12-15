import { NavLink } from 'react-router';
import styles from './Sidebar.module.css';

// Paths are relative to the router's basename, /dashboard (App.tsx).
const links = [
  { label: 'Home', to: '/' },
  { label: 'Webhook events', to: '/webhook-events' },
  { label: 'Ledger accounts', to: '/ledger-accounts' },
];

interface SidebarProps {
  id: string;
  open: boolean;
  /** Called when a link is clicked. */
  onNavigate: () => void;
}

/**
 * The dashboard's main navigation. It stays in the page when closed, so that CSS can animate
 * it both ways (Sidebar.module.css).
 */
export function Sidebar({ id, open, onNavigate }: SidebarProps) {
  return (
    <nav
      id={id}
      className={open ? styles.sidebar : `${styles.sidebar} ${styles.closed}`}
      aria-label="Main"
    >
      <ul className={styles.links}>
        {links.map((link) => (
          <li key={link.to}>
            {/* NavLink sets aria-current="page" on the current page's link, which the CSS
                highlights. */}
            <NavLink className={styles.link} to={link.to} onClick={onNavigate}>
              {link.label}
            </NavLink>
          </li>
        ))}
      </ul>
    </nav>
  );
}
