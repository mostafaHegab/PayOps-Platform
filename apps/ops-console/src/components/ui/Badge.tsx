import styles from './Badge.module.css';

export type Tone = 'teal' | 'blue' | 'violet' | 'amber' | 'red' | 'grey';

/** A small coloured label. The text carries the meaning; the colour only helps to scan. */
export function Badge({ tone, text }: { tone: Tone; text: string }) {
  return <span className={`${styles.badge} ${styles[tone]}`}>{text}</span>;
}
