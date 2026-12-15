import { Link } from 'react-router';
import { Icon, type IconName } from '../../components/ui/Icon';
import styles from './HomePage.module.css';

interface Section {
  to: string;
  icon: IconName;
  title: string;
  description: string;
  planned?: boolean;
}

const sections: Section[] = [
  {
    to: '/webhook-events',
    icon: 'inbox',
    title: 'Webhook events',
    description: 'Find the events payment providers sent, see their details and replay them.',
  },
  {
    to: '/ledger-accounts',
    icon: 'ledger',
    title: 'Ledger accounts',
    description: 'Merchant balances and the double-entry postings behind them.',
    planned: true,
  },
];

/** The dashboard's home page, at /dashboard: a welcome and a way into each section. */
export function HomePage() {
  return (
    <>
      <section className={styles.welcome}>
        <h1>Welcome to PayOps</h1>
        <p>Follow every payment event, from the provider's webhook to the ledger.</p>
      </section>
      <div className={styles.cards}>
        {sections.map((section) => (
          <Link key={section.to} className={styles.card} to={section.to}>
            <span className={styles.icon}>
              <Icon name={section.icon} size={24} />
            </span>
            <span>
              <strong className={styles.title}>
                {section.title}
                {section.planned && <span className={styles.planned}>Planned</span>}
              </strong>
              {section.description}
            </span>
            <span className={styles.arrow}>
              <Icon name="arrow" />
            </span>
          </Link>
        ))}
      </div>
    </>
  );
}
