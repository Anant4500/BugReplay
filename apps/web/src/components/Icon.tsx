const paths = {
  overview: 'M2.5 13.5v-5M8 13.5v-11M13.5 13.5v-7',
  recordings:
    'M3.4 3h9.2a1.6 1.6 0 0 1 1.6 1.6v6.8a1.6 1.6 0 0 1-1.6 1.6H3.4a1.6 1.6 0 0 1-1.6-1.6V4.6A1.6 1.6 0 0 1 3.4 3zM6.6 5.9v4.2L10 8z',
  error: 'M8 2.2l6.2 11.3H1.8zM8 6.6v3.2M8 11.6v.1',
  settings:
    'M2 4.5h7M12.5 4.5H14M2 11.5h1.5M7 11.5h7M12.5 4.5a1.7 1.7 0 1 1-3.4 0 1.7 1.7 0 0 1 3.4 0zM6.9 11.5a1.7 1.7 0 1 1-3.4 0 1.7 1.7 0 0 1 3.4 0z',
  click: 'M5 2.5v9l2.4-2.2 1.7 3.9 1.7-.8-1.7-3.8h3.2z',
  request: 'M2 5.5h11M10 2.5l3 3-3 3M14 10.5H3M6 7.5l-3 3 3 3',
  message: 'M13.8 8A5.8 5.8 0 1 1 2.2 8a5.8 5.8 0 0 1 11.6 0zM8 5v3.4M8 10.8v.1',
  page: 'M3.5 1.8h6l3 3v9.4h-9z',
  open: 'M4.5 6.2L8 9.8l3.5-3.6',
};

export type IconName = keyof typeof paths;

/** Only for the eye. The text beside it says the same. */
export function Icon({ name, className = '' }: { name: IconName; className?: string }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 16 16"
      className={`size-4 shrink-0 fill-none stroke-current stroke-[1.5] ${className}`}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={paths[name]} />
    </svg>
  );
}
