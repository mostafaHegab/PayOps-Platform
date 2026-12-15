import { useId, useState } from 'react';
import { NavLink, useLocation } from 'react-router';
import { Icon, type IconName } from '../ui/Icon';
import styles from './Sidebar.module.css';

interface SidebarGroupProps {
  label: string;
  icon: IconName;
  /** Where the group's pages are: every link's path starts with it. */
  basePath: string;
  links: { label: string; to: string }[];
  /** Called when a link is clicked. */
  onNavigate: () => void;
}

/** A sidebar entry that opens and closes a list of links instead of being one itself. */
export function SidebarGroup({ label, icon, basePath, links, onNavigate }: SidebarGroupProps) {
  const listId = useId();
  const active = useLocation().pathname.startsWith(basePath);
  // null until the user clicks: then the group is open exactly while one of its pages is.
  const [toggled, setToggled] = useState<boolean | null>(null);
  const open = toggled ?? active;

  return (
    <>
      <button
        type="button"
        className={`${styles.link} ${styles.groupButton} ${active ? styles.activeGroup : ''}`}
        aria-expanded={open}
        aria-controls={listId}
        onClick={() => setToggled(!open)}
      >
        <Icon name={icon} />
        {label}
        <span className={styles.chevron}>
          <Icon name="chevron" size={16} />
        </span>
      </button>
      {/* Stays in the page when closed, so that CSS can animate it both ways. */}
      <div id={listId} className={open ? styles.group : `${styles.group} ${styles.groupClosed}`}>
        <ul className={styles.subLinks}>
          {links.map((link) => (
            <li key={link.to}>
              <NavLink className={styles.link} to={link.to} onClick={onNavigate}>
                {link.label}
              </NavLink>
            </li>
          ))}
        </ul>
      </div>
    </>
  );
}
