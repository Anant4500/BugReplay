import '@rrweb/replay/dist/style.css';
import { useEffect, useRef, useState, type RefObject } from 'react';
import type { PageSize } from '../lib/use-replayer.ts';

interface PlayerStageProps {
  rootRef: RefObject<HTMLDivElement | null>;
  size: PageSize | null;
}

/** Shows the recorded page at its original layout, scaled down to the space that is left. */
export function PlayerStage({ rootRef, size }: PlayerStageProps) {
  const frameRef = useRef<HTMLDivElement>(null);
  const [space, setSpace] = useState({ width: 0, height: 0 });

  useEffect(() => {
    const frame = frameRef.current;
    if (!frame) return;
    const observer = new ResizeObserver(() => {
      setSpace({ width: frame.clientWidth, height: window.innerHeight * 0.65 });
    });
    observer.observe(frame);
    return () => observer.disconnect();
  }, []);

  const scale = size ? Math.min(space.width / size.width, space.height / size.height, 1) : 0;
  return (
    <div
      ref={frameRef}
      className="flex min-h-40 justify-center overflow-hidden rounded-md border border-slate-300 bg-slate-100"
    >
      <div style={size ? { width: size.width * scale, height: size.height * scale } : undefined}>
        {/* Inert: the page is a picture of the past, so nobody should tab into it or click it. */}
        <div
          ref={rootRef}
          inert
          data-testid="stage"
          className="origin-top-left bg-white [&_iframe]:border-0"
          style={size ? { width: size.width, transform: `scale(${scale})` } : undefined}
        />
      </div>
    </div>
  );
}
