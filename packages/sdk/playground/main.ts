import { init, type InitOptions } from '../src/index.ts';

// The automatic tests choose the settings through window.name, because the page's own address is one
// of the things they check.
const settings = window.name.startsWith('{')
  ? (JSON.parse(window.name) as Partial<InitOptions>)
  : {};

// Set by `npm run playground -w bugreplay-sdk -- pk_…`, to record into a project of the real API.
const realKey = import.meta.env.VITE_PROJECT_KEY as string | undefined;

const bugreplay = init({
  projectKey: realKey ?? 'pk_playground',
  endpoint: `http://localhost:${realKey ? 4000 : 4500}/ingest/v1/batch`,
  ...settings,
});
Object.assign(window, { bugreplay });

const on = (id: string, run: () => unknown) =>
  document.getElementById(id)?.addEventListener('click', () => void run());

on('add', () => {
  const item = document.createElement('li');
  item.textContent = `Shoes ${document.querySelectorAll('#cart li').length + 1}`;
  document.getElementById('cart')?.append(item);
});
on('crash', () => {
  throw new TypeError('Cannot pay for ana@example.com');
});
on('fail', () => fetch('/no-such-page?session=request-secret', { method: 'POST' }));
