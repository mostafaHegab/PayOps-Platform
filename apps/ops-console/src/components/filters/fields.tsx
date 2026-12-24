import { useI18n } from '../../i18n';
import styles from './filters.module.css';

interface FieldProps {
  label: string;
  name: string;
  /** The active filter, or null. */
  value: string | null;
}

/** A filter on an exact value, e.g. an id. */
export function TextField({ label, name, value }: FieldProps) {
  return (
    <label className={styles.field}>
      {label}
      {/* dir="auto": an ID is written from left to right, also on an Arabic page. */}
      <input
        className={styles.control}
        name={name}
        dir="auto"
        maxLength={128}
        defaultValue={value ?? ''}
      />
    </label>
  );
}

interface SelectFieldProps extends FieldProps {
  options: string[];
  /** What to show for an option, when it isn't the value itself. */
  labels?: Record<string, string>;
}

/** A filter with a fixed list of values. */
export function SelectField({ label, name, value, options, labels = {} }: SelectFieldProps) {
  const { t } = useI18n();
  return (
    <label className={styles.field}>
      {label}
      <select className={styles.control} name={name} defaultValue={value ?? ''}>
        <option value="">{t.filters.all}</option>
        {options.map((option) => (
          <option key={option} value={option}>
            {labels[option] ?? option}
          </option>
        ))}
      </select>
    </label>
  );
}
