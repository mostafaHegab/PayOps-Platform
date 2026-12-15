import { NavLink } from 'react-router';
import { Icon, type IconName } from '../ui/Icon';
import styles from './Sidebar.module.css';

// Paths are relative to the router's basename, /dashboard (App.tsx).
const links: { label: string; to: string; icon: IconName }[] = [
  { label: 'Home', to: '/', icon: 'home' },
  { label: 'Webhook events', to: '/webhook-events', icon: 'inbox' },
  { label: 'Ledger accounts', to: '/ledger-accounts', icon: 'ledger' },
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
              <Icon name={link.icon} />
              {link.label}
            </NavLink>
          </li>
        ))}
      </ul>
    </nav>
  );
}
