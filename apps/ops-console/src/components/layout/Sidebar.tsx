import { NavLink } from 'react-router';
import { useI18n } from '../../i18n';
import { Icon, type IconName } from '../ui/Icon';
import styles from './Sidebar.module.css';
import { SidebarGroup } from './SidebarGroup';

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
  const t = useI18n().t.layout;
  // Paths are relative to the router's basename, /dashboard (App.tsx).
  const links: { label: string; to: string; icon: IconName }[] = [
    { label: t.home, to: '/', icon: 'home' },
    { label: t.webhookEvents, to: '/webhook-events', icon: 'inbox' },
  ];
  const ledgerLinks = [
    { label: t.merchants, to: '/ledger-accounts/merchants' },
    { label: t.transactions, to: '/ledger-accounts/transactions' },
    { label: t.deadLetter, to: '/ledger-accounts/dead-letter' },
  ];

  return (
    <nav
      id={id}
      className={open ? styles.sidebar : `${styles.sidebar} ${styles.closed}`}
      aria-label={t.mainNavigation}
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
        <li>
          <SidebarGroup
            label={t.ledgerAccounts}
            icon="ledger"
            basePath="/ledger-accounts"
            links={ledgerLinks}
            onNavigate={onNavigate}
          />
        </li>
        <li>
          <NavLink className={styles.link} to="/copilot" onClick={onNavigate}>
            <Icon name="chat" />
            {t.copilot}
          </NavLink>
        </li>
        <li>
          <NavLink className={styles.link} to="/services-health" onClick={onNavigate}>
            <Icon name="pulse" />
            {t.servicesHealth}
          </NavLink>
        </li>
      </ul>
    </nav>
  );
}
