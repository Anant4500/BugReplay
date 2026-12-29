import type { ReactNode } from 'react';
import { Icon, type IconName } from './Icon.tsx';

const tones = { normal: 'text-soft', warn: 'text-warn', danger: 'text-danger' };

interface EventLineProps {
  /** Such as "0:31". */
  time: string;
  icon: IconName;
  tone?: keyof typeof tones;
  title: ReactNode;
  /** A second, quieter line. */
  note?: ReactNode;
  /** The places in the code, for an error. */
  stack?: string;
}

/** One thing that happened during a visit. */
export function EventLine({ time, icon, tone = 'normal', title, note, stack }: EventLineProps) {
  return (
    <span className="block">
      <span className="flex gap-3">
        <span className="w-9 shrink-0 text-soft tabular-nums">{time}</span>
        <Icon name={icon} className={`mt-[3px] ${tones[tone]}`} />
        <span className="min-w-0 grow">
          <span className="block wrap-anywhere">{title}</span>
          {note && <span className={`block text-sm wrap-anywhere ${tones[tone]}`}>{note}</span>}
        </span>
      </span>
      {stack && (
        <span className="mt-2.5 block max-h-32 overflow-y-auto rounded-md border border-danger-line bg-panel px-3 py-2.5 font-mono text-[13px]/6 wrap-anywhere whitespace-pre-wrap">
          {stack}
        </span>
      )}
    </span>
  );
}

/** The look of a row. Uncaught errors stand out from everything else. */
export const eventRowClass = (isError: boolean) =>
  isError ? 'border-y border-danger-line bg-danger-soft px-4 py-3.5' : 'px-4 py-2.5';
