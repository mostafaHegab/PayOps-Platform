import { Icon } from '../icons';
import styles from './SiteHeader.module.css';

/** In-page sections the header links to (ids on the home page), not routes. */
const sections = [
  { id: 'overview', label: 'Overview' },
  { id: 'capabilities', label: 'Capabilities' },
  { id: 'how-it-works', label: 'How it works' },
];

/**
 * The top bar: product name and links to the sections of the page.
 */
export function SiteHeader() {
  return (
    <header className={styles.header}>
      <div className={styles.inner}>
        <a className={styles.brand} href="#overview" aria-label="PayOps Ops Console, back to top">
          <span className={styles.mark}>
            <Icon name="logo" />
          </span>
          <span className={styles.name}>
            PayOps <span className={styles.product}>Ops Console</span>
          </span>
          {/* The console's screens are still being built; say so up front. */}
          <span className={styles.badge}>Preview</span>
        </a>
        <div className={styles.actions}>
          <nav aria-label="Page sections">
            <ul className={styles.links}>
              {sections.map((section) => (
                <li key={section.id}>
                  <a href={`#${section.id}`}>{section.label}</a>
                </li>
              ))}
            </ul>
          </nav>
          {/* No action yet: it will open the dashboard once the console has one. A <button>
              (not a link) until then, since there is nowhere to go. */}
          <button type="button" className={styles.cta}>
            Open dashboard
          </button>
        </div>
      </div>
    </header>
  );
}
