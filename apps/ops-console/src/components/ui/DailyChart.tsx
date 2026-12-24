import { useState } from 'react';
import { useI18n } from '../../i18n';
import type { Messages } from '../../i18n/en';
import { axisTicks } from '../../lib/chartDays';
import styles from './DailyChart.module.css';

export interface DailyCount {
  /** YYYY-MM-DD. */
  day: string;
  count: number;
}

export type ChartUnit = keyof Messages['chart']['units'];

interface DailyChartProps {
  title: string;
  /** What is counted, for the tooltip and the table. */
  unit: ChartUnit;
  /** One entry per day, oldest first, also for the days with 0. */
  data: DailyCount[];
}

// T00:00: without it the day would be read as midnight UTC, the day before in America.
const toDate = (day: string) => new Date(`${day}T00:00`);

/**
 * A bar per day, made of plain HTML elements: no chart library. Hovering a day shows its
 * number; the table below has all of them, for the keyboard and for screen readers.
 */
export function DailyChart({ title, unit, data }: DailyChartProps) {
  const { t, formatNumber, formatShortDay, formatWeekday, formatLongDay } = useI18n();
  const [hovered, setHovered] = useState<number | null>(null);
  const ticks = axisTicks(Math.max(...data.map((entry) => entry.count)));
  const top = ticks[ticks.length - 1];
  const percentOf = (value: number) => `${(value / top) * 100}%`;
  // About 5 dates fit on a phone. Counted from the end, so the last day always has one.
  const labelEvery = Math.ceil(data.length / 5);
  const active = hovered === null ? null : data[hovered];

  return (
    <div>
      <div className={styles.chart} aria-hidden="true">
        {ticks.map((tick) => (
          <div key={tick} className={styles.gridline} style={{ bottom: percentOf(tick) }}>
            <span className={styles.tick}>{formatNumber(tick)}</span>
          </div>
        ))}

        <div className={styles.columns} onPointerLeave={() => setHovered(null)}>
          {data.map(({ day, count }, index) => (
            // The whole column reacts to the pointer: a short bar is hard to hit.
            <div
              key={day}
              className={styles.column}
              onPointerEnter={() => setHovered(index)}
              onPointerDown={() => setHovered(index)}
            >
              <div className={styles.bar} style={{ height: percentOf(count) }} />
              {(data.length - 1 - index) % labelEvery === 0 && (
                <span className={styles.day}>{formatShortDay(toDate(day))}</span>
              )}
            </div>
          ))}
        </div>

        {active && hovered !== null && (
          <div
            className={styles.tooltip}
            style={
              // Grows away from the nearest edge, so it never leaves the chart. "Inline start"
              // is the left, or the right in Arabic, where the whole chart is mirrored.
              hovered < data.length / 2
                ? { insetInlineStart: `${(hovered / data.length) * 100}%` }
                : { insetInlineEnd: `${((data.length - 1 - hovered) / data.length) * 100}%` }
            }
          >
            {/* Short texts, so that the tooltip fits on a phone. */}
            <strong>{t.chart.units[unit].count(active.count)}</strong>
            {formatWeekday(toDate(active.day))}
          </div>
        )}
      </div>

      <details className={styles.details}>
        <summary>{t.chart.showTable}</summary>
        <div className={styles.tableScroll}>
          <table aria-label={title}>
            <thead>
              <tr>
                <th>{t.chart.day}</th>
                <th>{t.chart.units[unit].name}</th>
              </tr>
            </thead>
            <tbody>
              {data.map(({ day, count }) => (
                <tr key={day}>
                  <td>{formatLongDay(toDate(day))}</td>
                  <td>{formatNumber(count)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </div>
  );
}
