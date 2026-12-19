import type { ChatCodeIntentMap } from "../../../../../components-svelte/src/lib/chat-code.js";

declare const CHAT_CODE_CSS: string;
let sheet: CSSStyleSheet | undefined;

// Shared imports also run in SSR, where DOM constructors are unavailable.
export const Base = typeof HTMLElement === "undefined" ? class {} as typeof HTMLElement : HTMLElement;

/** Adopt the shared sheet, else link a same-origin `/chat-code.css` (or `stylesheet-href`). */
export function applyStyles(root: ShadowRoot, host: HTMLElement) {
  if ("adoptedStyleSheets" in root && typeof CSSStyleSheet !== "undefined"
    && typeof CSSStyleSheet.prototype.replaceSync === "function") {
    try {
      if (!sheet) {
        const next = new CSSStyleSheet();
        next.replaceSync(CHAT_CODE_CSS);
        sheet = next;
      }
      root.adoptedStyleSheets = [sheet];
      return;
    } catch {
      // Partial implementations may expose the API but refuse construction.
    }
  }
  let url: URL;
  try {
    url = new URL("/chat-code.css", window.origin);
  } catch {
    return; // An opaque origin has no same-origin stylesheet. Keep rendering.
  }
  const href = host.getAttribute("stylesheet-href");
  if (href) {
    try {
      const candidate = new URL(href, host.baseURI);
      if (candidate.origin === url.origin && candidate.protocol === url.protocol) url = candidate;
    } catch {
      // Keep the same-origin default for malformed URLs.
    }
  }
  const link = root.querySelector("link") ?? document.createElement("link");
  link.rel = "stylesheet";
  link.href = url.href;
  if (root.firstChild !== link) root.prepend(link);
}

/** Build a node: `h("p", "st-x", "text")`. Text is always assigned as text. */
export function h<K extends keyof HTMLElementTagNameMap>(tag: K, className = "", text?: string) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

export function setText(node: Element, text: string) {
  if (node.textContent !== text) node.textContent = text;
}

/** Keyed in-place reconciliation: keeps nodes (and focus) for stable keys. */
export function reconcile<T>(
  parent: Element, items: readonly T[], key: (item: T, index: number) => string, tag: (item: T) => string,
  create: (item: T) => HTMLElement, update: (node: HTMLElement, item: T) => void, after: Node | null = null
) {
  const previous = new Map<string, HTMLElement>();
  for (const node of Array.from(parent.children) as HTMLElement[]) {
    if (node.dataset.key !== undefined) previous.set(node.dataset.key, node);
  }
  let cursor: Node | null = after ? after.nextSibling : parent.firstChild;
  items.forEach((item, index) => {
    const id = key(item, index);
    let node = previous.get(id);
    previous.delete(id);
    if (node && node.localName !== tag(item)) {
      if (cursor === node) cursor = node.nextSibling;
      node.remove();
      node = undefined;
    }
    if (!node) { node = create(item); node.dataset.key = id; }
    if (cursor !== node) parent.insertBefore(node, cursor);
    cursor = node.nextSibling;
    update(node, item);
  });
  for (const stale of previous.values()) stale.remove();
}

export abstract class ChatCodeElement extends Base {
  static observedAttributes = ["stylesheet-href"];
  static properties: readonly string[] = [];
  /** Declared keys the element also writes itself (user expansion): `replace` keeps them when omitted. */
  static localState: readonly string[] = [];
  protected readonly root = this.attachShadow({ mode: "open" });
  protected props: Record<string, unknown> = {};

  connectedCallback() {
    applyStyles(this.root, this);
    // Replay assignments made before customElements.define through the accessors.
    for (const key of (this.constructor as typeof ChatCodeElement).properties) {
      if (Object.hasOwn(this, key)) {
        const value = (this as Record<string, unknown>)[key];
        Reflect.deleteProperty(this, key);
        Reflect.set(this, key, value);
      }
    }
    this.render();
  }

  /** Sets several properties with a single render. */
  assign(values: object) {
    Object.assign(this.props, values);
    if (this.isConnected) this.render();
  }

  /**
   * Applies a complete declarative snapshot with a single render: a declared
   * key absent from `values` resets to its default (local state excepted).
   */
  replace(values: object) {
    const { properties: keys, localState } = this.constructor as typeof ChatCodeElement;
    for (const key of keys) {
      if (!(key in values) && !localState.includes(key)) delete this.props[key];
    }
    this.assign(values);
  }

  attributeChangedCallback() { if (this.isConnected) applyStyles(this.root, this); }

  protected emit<K extends keyof ChatCodeIntentMap>(name: K, detail: ChatCodeIntentMap[K]) {
    this.dispatchEvent(new CustomEvent(name, { detail, bubbles: true, composed: true }));
  }

  protected abstract render(): void;
}

/** Declares JS-only properties that re-render the element on assignment. */
export function properties(target: typeof ChatCodeElement, keys: readonly string[]) {
  target.properties = keys;
  for (const key of keys) {
    Object.defineProperty(target.prototype, key, {
      configurable: true,
      get(this: ChatCodeElement) { return (this as unknown as { props: Record<string, unknown> }).props[key]; },
      set(this: ChatCodeElement, value: unknown) {
        (this as unknown as { props: Record<string, unknown> }).props[key] = value;
        if (this.isConnected) (this as unknown as { render(): void }).render();
      }
    });
  }
}

const ICONS = {
  chevron: "M9 18l6-6-6-6",
  wrench: "M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.8-3.8a6 6 0 0 1-7.9 7.9l-6.9 6.9a2.1 2.1 0 0 1-3-3l6.9-6.9a6 6 0 0 1 7.9-7.9z",
  terminal: "M4 17l6-6-6-6M12 19h8",
  shield: "M20 13c0 5-3.5 7.5-7.7 9a1 1 0 0 1-.7 0C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.2-2.7a1.2 1.2 0 0 1 1.5 0C14.5 3.8 17 5 19 5a1 1 0 0 1 1 1z"
} as const;

/** Decorative stroke icon built through the DOM, never through markup strings. */
export function icon(name: keyof typeof ICONS, size = 16) {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  for (const [attr, value] of Object.entries({
    viewBox: "0 0 24 24", width: String(size), height: String(size), fill: "none",
    stroke: "currentColor", "stroke-width": "2", "stroke-linecap": "round", "stroke-linejoin": "round",
    "aria-hidden": "true"
  })) svg.setAttribute(attr, value);
  const path = document.createElementNS(svg.namespaceURI, "path");
  path.setAttribute("d", ICONS[name]);
  svg.append(path);
  return svg;
}
