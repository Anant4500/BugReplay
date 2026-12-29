import { expect, test } from 'vitest';
import { createPageText } from './page-text.ts';

let nextId = 1;
const text = (textContent: string) => ({ id: nextId++, textContent });
const element = (tagName: string, childNodes: object[] = [], attributes = {}) => ({
  id: nextId++,
  tagName,
  attributes,
  childNodes,
});

test('names the button or link around the clicked element', () => {
  const icon = element('svg');
  const word = element('b', [text('now')]);
  const pay = element('BUTTON', [icon, text(' Pay \n '), word]);
  const cart = element('a', [element('img', [], { alt: 'Cart' })]);
  const close = element('button', [text('x')], { 'aria-label': 'Close' });
  const page = createPageText();
  page.load({ id: nextId++, childNodes: [element('body', [pay, cart, close])] });
  expect(page.describeClick(word.id)).toBe('Clicked “Pay now”');
  expect(page.describeClick(icon.id)).toBe('Clicked “Pay now”');
  expect(page.describeClick(cart.id)).toBe('Clicked “Cart”');
  expect(page.describeClick(close.id)).toBe('Clicked “Close”');
});

test('says less when there is no name, and never what is inside a field', () => {
  const input = element('input', [], { value: '****' });
  const empty = element('button');
  const paragraph = element('p', [text('A long story')]);
  const page = createPageText();
  page.load(element('body', [input, empty, paragraph]));
  expect(page.describeClick(input.id)).toBe('Clicked a field');
  expect(page.describeClick(empty.id)).toBe('Clicked a button');
  expect(page.describeClick(paragraph.id)).toBe('Clicked on the page');
  expect(page.describeClick(9999)).toBe('Clicked on the page');
  expect(page.describeClick('x')).toBe('Clicked on the page');
});

test('knows elements and texts that appeared later, and forgets the page before', () => {
  const body = element('body');
  const word = text('Buy');
  const button = element('button', [word]);
  const page = createPageText();
  page.load(body);
  page.change({ adds: [{ parentId: body.id, node: button }] });
  expect(page.describeClick(button.id)).toBe('Clicked “Buy”');
  page.change({ texts: [{ id: word.id, value: 'Sold out' }] });
  expect(page.describeClick(button.id)).toBe('Clicked “Sold out”');
  page.load(element('body'));
  expect(page.describeClick(button.id)).toBe('Clicked on the page');
});

test('made-up pages cannot break or block it', () => {
  const page = createPageText();
  let deep: object = element('button', [text('x'.repeat(5000))]);
  for (let i = 0; i < 50_000; i++) deep = element('div', [deep]);
  const loop = { id: 7, tagName: 'button', childNodes: [{ id: 7, childNodes: [{ id: 7 }] }] };
  const started = performance.now();
  for (const value of [null, 1, 'x', {}, { id: 'a' }, { id: 1, childNodes: 5 }, deep, loop]) {
    page.load(value);
    page.describeClick(7);
  }
  for (const value of [null, {}, { adds: 1 }, { adds: [null, {}] }, { texts: [null, { id: 1 }] }]) {
    page.change(value);
  }
  expect(performance.now() - started).toBeLessThan(1000);
  page.load(element('button', [text('y'.repeat(5000))]));
  expect(page.describeClick(nextId - 1)).toBe(`Clicked “${'y'.repeat(60)}…”`);
});

test('new elements are read in the order of the page, not of the recording', () => {
  const page = createPageText();
  const link = element('a', []);
  page.load({ id: nextId++, childNodes: [element('body', [link])] });
  const [open, count, close] = [text('Cart ('), text('1'), text(')')];
  // rrweb reports the last one first and names its neighbour.
  page.change({
    adds: [
      { parentId: link.id, nextId: null, node: close },
      { parentId: link.id, nextId: close.id, node: count },
      { parentId: link.id, nextId: count.id, node: open },
    ],
  });
  expect(page.describeClick(link.id)).toBe('Clicked “Cart (1)”');
});
