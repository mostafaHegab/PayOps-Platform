import { useState } from 'react';
import { Outlet } from 'react-router';
import styles from './DashboardLayout.module.css';
import { Header } from './Header';
import { Sidebar } from './Sidebar';

const SIDEBAR_ID = 'dashboard-sidebar';

/** Whether the screen is wide enough to show the sidebar beside the page (same breakpoint as the CSS). */
function isWideScreen(): boolean {
  return window.matchMedia('(min-width: 721px)').matches;
}

/**
 * The frame around every dashboard page: header on top, sidebar on the left, page content.
 * Owns the sidebar's open state because the header's button changes it and the sidebar reads it.
 */
export function DashboardLayout() {
  // Open on wide screens, closed on phones, where it would cover the page. The function itself
  // is passed, not its result, so the screen is only measured on the first render.
  const [sidebarOpen, setSidebarOpen] = useState(isWideScreen);

  /** On phones the sidebar covers the page, so close it once a link is chosen. */
  function handleNavigate() {
    if (!isWideScreen()) {
      setSidebarOpen(false);
    }
  }

  return (
    <div className={styles.layout}>
      <Header
        sidebarId={SIDEBAR_ID}
        sidebarOpen={sidebarOpen}
        onToggleSidebar={() => setSidebarOpen((open) => !open)}
      />
      <div className={styles.body}>
        <Sidebar id={SIDEBAR_ID} open={sidebarOpen} onNavigate={handleNavigate} />
        <main className={styles.content}>
          {/* The page of the current route (App.tsx). */}
          <Outlet />
        </main>
      </div>
    </div>
  );
}
