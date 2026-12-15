import styles from './Sidebar.module.css';

// Placeholders: the links go nowhere ("#") until the pages and a router exist. Home is the
// page that is always shown, so it is the one marked as current.
const links = [
  { label: 'Home', href: '#', current: true },
  { label: 'Webhook events', href: '#', current: false },
  { label: 'Ledger accounts', href: '#', current: false },
];

interface SidebarProps {
  id: string;
  open: boolean;
}

/**
 * The dashboard's main navigation. It stays in the page when closed, so that CSS can animate
 * it both ways (Sidebar.module.css).
 */
export function Sidebar({ id, open }: SidebarProps) {
  return (
    <nav
      id={id}
      className={open ? styles.sidebar : `${styles.sidebar} ${styles.closed}`}
      aria-label="Main"
    >
      <ul className={styles.links}>
        {links.map((link) => (
          <li key={link.label}>
            <a
              className={styles.link}
              href={link.href}
              aria-current={link.current ? 'page' : undefined}
            >
              {link.label}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}
