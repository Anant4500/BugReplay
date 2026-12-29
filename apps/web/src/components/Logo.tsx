/** A small visit: three normal moments, and the one that broke. */
export function Logo({ className = 'text-lg' }: { className?: string }) {
  return (
    <span className={`inline-flex items-center gap-2 font-bold tracking-tight ${className}`}>
      <svg aria-hidden="true" viewBox="0 0 25 20" className="h-[0.95em]">
        <path d="M0 11h4v9H0zM7 6h4v14H7zM21 9h4v11h-4z" className="fill-ink" />
        <path d="M14 0h4v20h-4z" className="fill-danger" />
      </svg>
      BugReplay
    </span>
  );
}
