const MAX_LABEL = 60;
/** Enough for any button or link, and a limit for made-up pages. */
const MAX_VISITED = 200;
const MAX_PARENTS = 8;

const CLICKABLE = new Set(['button', 'a', 'summary', 'label', 'option']);
const FIELDS = new Set(['input', 'textarea', 'select']);

interface PageNode {
  tag: string;
  text: string;
  label: string;
  parentId: number | null;
  children: number[];
}

type RawNode = {
  id?: unknown;
  tagName?: unknown;
  textContent?: unknown;
  attributes?: Record<string, unknown> | null;
  childNodes?: unknown;
};

const asText = (value: unknown) => (typeof value === 'string' ? value : '');

/**
 * Remembers the texts of a recorded page, to say what a visitor clicked. The recording knows only the
 * number of an element. Private texts were already hidden in the visitor's browser.
 */
export function createPageText() {
  const nodes = new Map<number, PageNode>();

  /** Without recursion: a made-up page could be nested so deep that it breaks the browser. */
  function add(root: unknown, rootParentId: number | null) {
    const waiting: [unknown, number | null][] = [[root, rootParentId]];
    for (let next = waiting.pop(); next; next = waiting.pop()) {
      const [value, parentId] = next;
      if (typeof value !== 'object' || value === null) continue;
      const raw = value as RawNode;
      if (typeof raw.id !== 'number') continue;
      const attributes = raw.attributes ?? {};
      const children = Array.isArray(raw.childNodes) ? (raw.childNodes as unknown[]) : [];
      nodes.set(raw.id, {
        tag: asText(raw.tagName).toLowerCase(),
        text: asText(raw.textContent),
        label: asText(attributes['aria-label']) || asText(attributes.alt),
        parentId,
        children: children.flatMap((child) => {
          const id = (child as RawNode | null)?.id;
          return typeof id === 'number' ? [id] : [];
        }),
      });
      for (const child of children) waiting.push([child, raw.id]);
    }
  }

  function textOf(id: number): string {
    let text = '';
    let previous: PageNode | undefined;
    const waiting = [id];
    for (let visited = 0; waiting.length > 0 && visited < MAX_VISITED; visited++) {
      const node = nodes.get(waiting.pop()!);
      if (!node) continue;
      // Texts side by side belong together: "Cart (", "1" and ")". Everything else is a new word.
      const continues = !node.tag && previous?.tag === '' && previous.parentId === node.parentId;
      text += `${continues ? '' : ' '}${node.label || node.text}`;
      previous = node;
      if (text.length > MAX_LABEL * 4) break;
      if (!node.label) waiting.push(...node.children.toReversed());
    }
    const clean = text.replace(/\s+/g, ' ').trim();
    return clean.length > MAX_LABEL ? `${clean.slice(0, MAX_LABEL).trimEnd()}…` : clean;
  }

  return {
    /** A full copy of a page replaces everything. */
    load(page: unknown) {
      nodes.clear();
      add(page, null);
    },

    /** A change of the page: new elements and new texts. */
    change(data: unknown) {
      const { adds, texts } = (data ?? {}) as { adds?: unknown; texts?: unknown };
      if (Array.isArray(adds)) {
        for (const item of adds as ({
          parentId?: unknown;
          nextId?: unknown;
          node?: unknown;
        } | null)[]) {
          const parentId = typeof item?.parentId === 'number' ? item.parentId : null;
          add(item?.node, parentId);
          const id = (item?.node as RawNode | null | undefined)?.id;
          const parent = parentId === null ? undefined : nodes.get(parentId);
          if (parent && typeof id === 'number' && !parent.children.includes(id)) {
            const next = parent.children.indexOf(item?.nextId as number);
            parent.children.splice(next === -1 ? parent.children.length : next, 0, id);
          }
        }
      }
      if (Array.isArray(texts)) {
        for (const item of texts as ({ id?: unknown; value?: unknown } | null)[]) {
          const node = typeof item?.id === 'number' ? nodes.get(item.id) : undefined;
          if (node) node.text = asText(item?.value);
        }
      }
    },

    /** What a click on this element means to a person, such as "Clicked “Pay now”". */
    describeClick(id: unknown): string {
      let node = typeof id === 'number' ? nodes.get(id) : undefined;
      let nodeId = id as number;
      for (let step = 0; node && step < MAX_PARENTS; step++) {
        if (FIELDS.has(node.tag)) return 'Clicked a field';
        if (CLICKABLE.has(node.tag)) {
          const text = textOf(nodeId);
          return text ? `Clicked “${text}”` : `Clicked a ${node.tag === 'a' ? 'link' : 'button'}`;
        }
        if (node.parentId === null) break;
        nodeId = node.parentId;
        node = nodes.get(nodeId);
      }
      return 'Clicked on the page';
    },
  };
}
