import type { eventWithTime, serializedNodeWithId } from '@rrweb/types';
import { cleanText } from './clean-text.ts';
import { cleanUrl, maskInput } from './masking.ts';

// rrweb exports these numbers as TypeScript enums. Using them would load its code a second time.
const FULL_SNAPSHOT = 2;
const INCREMENTAL = 3;
const META = 4;
const PLUGIN = 6;
const SOURCE_MUTATION = 0;
const SOURCE_INPUT = 5;
const ELEMENT_NODE = 2;

type Attributes = Record<string, unknown>;

interface CleanOptions {
  maskAllInputs: boolean;
  /** Finds the page element for an rrweb id. */
  getNode: (id: number) => Node | null;
  /** The page's address, for reading relative links. */
  base: string;
}

/** Their value is a fixed choice or a button's label, not something the visitor typed. */
const FIXED_VALUE_TYPES = new Set(['checkbox', 'radio', 'button', 'submit', 'reset', 'image']);
/** Hidden even with maskAllInputs: false. Hidden fields often hold security tokens. */
const ALWAYS_MASKED_TYPES = new Set(['password', 'hidden', 'file']);

const LINK_ATTRIBUTES = new Set(['action', 'formaction', 'cite', 'ping', 'rr_src']);

/** Not "instanceof Element": elements inside an iframe have a different Element class. */
function asElement(node: Node | null): Element | null {
  return node?.nodeType === 1 ? (node as Element) : null;
}

function mustMask(tag: string, type: string, wasPassword: boolean, maskAll: boolean): boolean {
  if (tag === 'textarea' || tag === 'select') return maskAll;
  if (tag !== 'input' || FIXED_VALUE_TYPES.has(type)) return false;
  return maskAll || wasPassword || ALWAYS_MASKED_TYPES.has(type);
}

/** Cleans the attributes of one element, in place. */
function cleanAttributes(tag: string, type: string, attributes: Attributes, options: CleanOptions) {
  const { base, maskAllInputs } = options;
  for (const [name, value] of Object.entries(attributes)) {
    if (typeof value !== 'string') continue;
    const isLink = (name === 'href' || name === 'xlink:href') && (tag === 'a' || tag === 'area');
    const isFrame = name === 'src' && ['iframe', 'frame', 'embed'].includes(tag);

    if (name === 'value') {
      // rrweb masks the current value but can still send the original one from the HTML.
      if (mustMask(tag, type, 'data-rr-is-password' in attributes, maskAllInputs)) {
        attributes[name] = maskInput(value);
      }
    } else if (isLink || isFrame || LINK_ATTRIBUTES.has(name)) {
      attributes[name] = cleanUrl(value, base);
    } else if (name === 'srcdoc' || name === 'nonce' || name.startsWith('on')) {
      delete attributes[name];
    } else if (name === 'content' && tag === 'meta') {
      // Often a CSRF token or user data. Replay needs only the viewport.
      if (attributes.name !== 'viewport') delete attributes[name];
    } else if (name.startsWith('data-')) {
      attributes[name] = cleanText(value, base);
    }
  }
}

function cleanNode(node: serializedNodeWithId, options: CleanOptions): void {
  if (node.type === (ELEMENT_NODE as typeof node.type) && 'attributes' in node) {
    const type = typeof node.attributes.type === 'string' ? node.attributes.type.toLowerCase() : '';
    cleanAttributes(node.tagName.toLowerCase(), type, node.attributes, options);
  }
  if ('childNodes' in node) node.childNodes.forEach((child) => cleanNode(child, options));
}

/**
 * The second privacy pass, after rrweb's own masking. It changes the event in place, before it is
 * stored or sent.
 */
export function cleanEvent(event: eventWithTime, options: CleanOptions): eventWithTime {
  const type = event.type as number;
  const data = event.data as Record<string, unknown>;

  if (type === META) {
    data.href = cleanUrl(String(data.href), options.base);
  } else if (type === FULL_SNAPSHOT) {
    cleanNode(data.node as serializedNodeWithId, options);
  } else if (type === PLUGIN) {
    const payload = data.payload as { payload: string[]; trace: string[] };
    payload.payload = payload.payload.map((text) => cleanText(text, options.base));
    // The trace shows where the message came from, and the errors list has full stacks.
    payload.trace = [];
  } else if (type === INCREMENTAL && data.source === SOURCE_MUTATION) {
    const mutation = data as {
      adds: { node: serializedNodeWithId }[];
      attributes: { id: number; attributes: Attributes }[];
    };
    mutation.adds.forEach(({ node }) => cleanNode(node, options));
    for (const change of mutation.attributes) {
      const element = asElement(options.getNode(change.id));
      const [tag, inputType] = element
        ? [element.tagName.toLowerCase(), element.getAttribute('type')?.toLowerCase() ?? '']
        : // The element is gone, so assume the most private case.
          ['input', 'hidden'];
      cleanAttributes(tag, inputType, change.attributes, options);
    }
  } else if (type === INCREMENTAL && data.source === SOURCE_INPUT) {
    const element = asElement(options.getNode(data.id as number));
    const inputType = element?.getAttribute('type') ?? '';
    const tag = element?.tagName.toLowerCase() ?? 'input';
    const wasPassword = element?.hasAttribute('data-rr-is-password') ?? false;
    if (mustMask(tag, inputType.toLowerCase(), wasPassword, options.maskAllInputs || !element)) {
      data.text = maskInput(String(data.text));
    }
  }
  return event;
}
