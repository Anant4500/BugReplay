import { init, type InitOptions } from '../src/index.ts';

// The automatic tests choose the settings through window.name, because the page's own address is one
// of the things they check.
const settings = window.name.startsWith('{')
  ? (JSON.parse(window.name) as Partial<InitOptions>)
  : {};

const bugreplay = init({
  projectKey: 'pk_playground',
  endpoint: 'http://localhost:4500/ingest/v1/batch',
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
