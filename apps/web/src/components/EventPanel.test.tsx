// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, test } from 'vitest';
import type { ConsoleEntry } from '../lib/recording.ts';
import { EventPanel } from './EventPanel.tsx';

afterEach(cleanup);

test('a made-up console level is only a text, also if JavaScript knows the word', () => {
  const entry = (level: string, text: string): ConsoleEntry => {
    return { kind: 'console', time: 0, level, text, stack: '' };
  };
  const messages = [
    entry('warn', 'Normal'),
    entry('__proto__', 'First trick'),
    entry('constructor', 'Second trick'),
  ];
  render(
    <EventPanel visitor={[]} console={messages} requests={[]} timeMs={0} onSelect={() => {}} />,
  );
  for (const text of ['Console warning', 'First trick', '__proto__', 'constructor']) {
    expect(screen.getByText(text).textContent).toBe(text);
  }
});
