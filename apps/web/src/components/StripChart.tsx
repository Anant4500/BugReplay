interface StripChartProps {
  /** Heights from 0 to 100. */
  bars: number[];
  /** The positions of the bars with an error. */
  errors?: number[];
  /** Room for this many bars. A short visit then has a short strip and not wide bars. */
  slots?: number;
  className?: string;
}

/** A quiet moment is still a moment, so it keeps a low bar. */
const LOWEST = 5;
/** Errors are the highest bars, whatever the visitor did at that moment. */
const HIGHEST = 84;

const bar = (index: number, height: number) => `M${index * 10} ${100 - height}h6.6V100h-6.6z`;

/**
 * How busy a visit was, moment by moment. The text colour sets the colour of the bars. It is only for
 * the eye, so the page must also say in words that there was an error.
 */
export function StripChart({ bars, errors = [], slots = 1, className = '' }: StripChartProps) {
  const isError = new Set(errors);
  const normal = bars.map((height, index) =>
    isError.has(index) ? '' : bar(index, Math.max(LOWEST, (height / 100) * HIGHEST)),
  );
  return (
    <svg
      aria-hidden="true"
      viewBox={`0 0 ${Math.max(bars.length, slots) * 10 - 3.4} 100`}
      preserveAspectRatio="none"
      className={`block w-full ${className}`}
    >
      <path d={normal.join('')} className="fill-current" />
      <path d={errors.map((index) => bar(index, 100)).join('')} className="fill-danger" />
    </svg>
  );
}
