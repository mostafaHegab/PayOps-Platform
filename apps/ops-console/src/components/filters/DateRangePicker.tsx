import { useState, type FormEvent } from 'react';
import { useI18n } from '../../i18n';
import { datePresets, type DateRange } from '../../lib/dateRange';
import { Button } from '../ui/Button';
import styles from './filters.module.css';

interface DateRangePickerProps {
  value: DateRange;
  /** Gets the new range as URL filters: range, from and to. */
  onChange: (filters: { range: string; from: string; to: string }) => void;
}

/** A list of ready-made ranges, applied at once, and a custom one with two dates. */
export function DateRangePicker({ value, onChange }: DateRangePickerProps) {
  const { t } = useI18n();
  const applied = `${value.preset} ${value.from} ${value.to}`;
  // Set when "Custom range…" is picked but its dates are not applied yet: the range it was
  // picked over. When another range gets applied (also by browser back), it no longer counts.
  const [editingOver, setEditingOver] = useState<string | null>(null);
  const custom = editingOver === applied || value.preset === 'custom';

  function handleSelect(preset: string) {
    setEditingOver(preset === 'custom' ? applied : null);
    if (preset !== 'custom') {
      onChange({ range: preset, from: '', to: '' });
    }
  }

  function handleDates(from: string, to: string) {
    setEditingOver(null);
    onChange({ range: 'custom', from, to });
  }

  return (
    <>
      {/* The key makes new inputs when the applied dates change, e.g. on browser back. */}
      {custom && (
        <CustomDates key={applied} from={value.from} to={value.to} onApply={handleDates} />
      )}
      <select
        aria-label={t.filters.dateRange}
        className={styles.control}
        value={custom ? 'custom' : value.preset}
        onChange={(event) => handleSelect(event.target.value)}
      >
        {datePresets.map((preset) => (
          <option key={preset} value={preset}>
            {t.filters.presets[preset]}
          </option>
        ))}
      </select>
    </>
  );
}

interface CustomDatesProps {
  from: string;
  to: string;
  onApply: (from: string, to: string) => void;
}

function CustomDates({ from, to, onApply }: CustomDatesProps) {
  const { t } = useI18n();
  const [firstDay, setFirstDay] = useState(from);

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); // the browser would reload the page
    onApply(firstDay, String(new FormData(event.currentTarget).get('to')));
  }

  return (
    <form className={styles.dates} onSubmit={handleSubmit}>
      <input
        aria-label={t.filters.from}
        className={styles.control}
        type="date"
        required
        value={firstDay}
        onChange={(event) => setFirstDay(event.target.value)}
      />
      –{/* min: the browser refuses a last day before the first one. */}
      <input
        aria-label={t.filters.to}
        className={styles.control}
        name="to"
        type="date"
        required
        min={firstDay}
        defaultValue={to}
      />
      <Button type="submit" variant="primary">
        {t.filters.applyDates}
      </Button>
    </form>
  );
}
