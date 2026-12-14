// Small inline stroke icons (24x24, currentColor), so the page needs no icon library and no
// extra requests. Decorative only: each is aria-hidden, and the text next to it carries the
// meaning.

const paths = {
  inbox: 'M3 13h5l1.5 3h5L16 13h5M5 5h14l2 8v6H3v-6l2-8z',
  replay: 'M4 12a8 8 0 1 0 2.3-5.6M4 4v4.5h4.5',
  ledger: 'M5 4h11l3 3v13H5zM9 9h6M9 13h6M9 17h4',
  alert: 'M12 4l9 16H3l9-16zM12 10v4M12 17.5v.5',
  spark: 'M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5L18 18M18 6l-2.5 2.5M8.5 15.5L6 18',
  logo: 'M4 7h12a4 4 0 0 1 0 8H9v4M4 7v12M8 11h8',
} as const;

export type IconName = keyof typeof paths;

interface IconProps {
  name: IconName;
  className?: string;
}

/**
 * Renders one of the inline icons above.
 * @param props.name Which icon to draw.
 * @param props.className Sizing and colour from the caller's CSS (defaults to 1em).
 */
export function Icon({ name, className }: IconProps) {
  return (
    <svg
      className={className}
      width="1em"
      height="1em"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <path d={paths[name]} />
    </svg>
  );
}
