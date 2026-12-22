/** Line icons (24x24), drawn in the text colour of whatever they are placed in. */
const paths = {
  logo: 'M4 7h12a4 4 0 0 1 0 8H9v4M4 7v12M8 11h8',
  home: 'M4 11l8-7 8 7M6 9.5V20h12V9.5M10 20v-6h4v6',
  inbox: 'M3 13h5l1.5 3h5L16 13h5M5 5h14l2 8v6H3v-6l2-8z',
  ledger: 'M5 4h11l3 3v13H5zM9 9h6M9 13h6M9 17h4',
  chat: 'M4 5h16v11H10l-4 4v-4H4zM8 9h8M8 12h5',
  pulse: 'M3 12h4l3-7 4 14 3-7h4',
  card: 'M3 6h18v12H3zM3 10h18M7 15h3',
  code: 'M8 8l-4 4 4 4M16 8l4 4-4 4M13.5 5l-3 14',
  chevron: 'M6 9l6 6 6-6',
  arrow: 'M5 12h14M13 6l6 6-6 6',
  pencil: 'M4 20h4L19 9l-4-4L4 16v4zM13 7l4 4',
  trash: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v6M14 11v6',
} as const;

export type IconName = keyof typeof paths;

/** Decorative: hidden from screen readers, because the text next to it says the same. */
export function Icon({ name, size = 20 }: { name: IconName; size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={paths[name]} />
    </svg>
  );
}
