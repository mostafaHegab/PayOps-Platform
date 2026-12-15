import { useState, type ReactNode } from 'react';
import styles from './DashboardLayout.module.css';
import { Header } from './Header';
import { Sidebar } from './Sidebar';

const SIDEBAR_ID = 'dashboard-sidebar';

interface DashboardLayoutProps {
  /** The current page, shown next to the sidebar. */
  children?: ReactNode;
}

/**
 * The frame around every dashboard page: header on top, sidebar on the left, page content.
 * Owns the sidebar's open state because the header's button changes it and the sidebar reads it.
 */
export function DashboardLayout({ children }: DashboardLayoutProps) {
  // Open on wide screens, closed on phones, where it would cover the page (same breakpoint as
  // the CSS). A function, so the screen is only measured on the first render.
  const [sidebarOpen, setSidebarOpen] = useState(
    () => window.matchMedia('(min-width: 721px)').matches,
  );

  return (
    <div className={styles.layout}>
      <Header
        sidebarId={SIDEBAR_ID}
        sidebarOpen={sidebarOpen}
        onToggleSidebar={() => setSidebarOpen((open) => !open)}
      />
      <div className={styles.body}>
        <Sidebar id={SIDEBAR_ID} open={sidebarOpen} />
        <main className={styles.content}>{children}</main>
      </div>
    </div>
  );
}
