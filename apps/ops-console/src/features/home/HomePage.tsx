import { Icon } from '../../components/icons';
import { capabilities, flow, principles } from './content';
import styles from './HomePage.module.css';

/**
 * The landing page: what the console is for, what it will let operations staff do, and how
 * a payment event travels through the platform. Static content only: no routes, no API calls.
 */
export function HomePage() {
  return (
    <>
      <section id="overview" className={styles.hero} aria-labelledby="overview-title">
        <div className={styles.container}>
          <p className={styles.eyebrow}>Payments operations</p>
          <h1 id="overview-title" className={styles.title}>
            Every payment event, from provider webhook to ledger posting.
          </h1>
          <p className={styles.lead}>
            The Ops Console is where operations staff follow money through PayOps: the webhooks
            payment providers send, the double-entry ledger they produce, and the failures that need
            a person. Look up an event, see its postings, and fix what went wrong, safely.
          </p>
          <ul className={styles.facts} aria-label="At a glance">
            <li>
              <strong>Signed</strong> provider webhooks
            </li>
            <li>
              <strong>Double-entry</strong> ledger
            </li>
            <li>
              <strong>Idempotent</strong> replays
            </li>
          </ul>
        </div>
      </section>

      <section id="capabilities" className={styles.section} aria-labelledby="capabilities-title">
        <div className={styles.container}>
          <h2 id="capabilities-title" className={styles.sectionTitle}>
            What you can do
          </h2>
          <p className={styles.sectionLead}>
            One place for the work that keeps payments correct. Screens for each arrive in the
            coming releases.
          </p>
          <ul className={styles.cards}>
            {capabilities.map((capability) => (
              <li key={capability.title} className={styles.card}>
                <span className={styles.cardIcon}>
                  <Icon name={capability.icon} />
                </span>
                <h3 className={styles.cardTitle}>
                  {capability.title}
                  {capability.planned && <span className={styles.planned}>Planned</span>}
                </h3>
                <p>{capability.description}</p>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section
        id="how-it-works"
        className={`${styles.section} ${styles.muted}`}
        aria-labelledby="how-it-works-title"
      >
        <div className={styles.container}>
          <h2 id="how-it-works-title" className={styles.sectionTitle}>
            How money moves
          </h2>
          <ol className={styles.flow}>
            {flow.map((step, index) => (
              <li key={step.title} className={styles.step}>
                <span className={styles.stepNumber} aria-hidden="true">
                  {index + 1}
                </span>
                <h3 className={styles.stepTitle}>{step.title}</h3>
                <p>{step.description}</p>
              </li>
            ))}
          </ol>

          <h3 className={styles.principlesTitle}>Rules the platform never breaks</h3>
          <dl className={styles.principles}>
            {principles.map((principle) => (
              <div key={principle.title} className={styles.principle}>
                <dt>{principle.title}</dt>
                <dd>{principle.description}</dd>
              </div>
            ))}
          </dl>
        </div>
      </section>
    </>
  );
}
