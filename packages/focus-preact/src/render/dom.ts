/**
 * A minimal DOM for server-side rendering with Preact core.
 *
 * WHY THIS EXISTS
 * `preact-render-to-string` is not in the repository lockfile, and adding a
 * dependency is out of scope for this lot. Rather than reimplement hooks (the
 * hard part of any VNode-to-string renderer), this module provides the small
 * DOM surface Preact's diff actually touches and lets Preact itself run: the
 * DS components therefore execute their real code paths, hooks included, and
 * the serializer below turns the resulting tree into static HTML.
 *
 * WHAT IS NOT MODELLED
 * No layout, no events dispatch, no effects: `requestAnimationFrame` is a no-op
 * so passive effects never run during a build. Event handlers are stored and
 * ignored, which is exactly what a static render needs.
 */

export interface ShimNode {
  ownerDocument: ShimDocument;
  parentNode: ShimNode | null;
  childNodes: ShimNode[];
  nodeType: number;
}

const HTML_NAMESPACE = "http://www.w3.org/1999/xhtml";

class ShimText implements ShimNode {
  ownerDocument: ShimDocument;
  parentNode: ShimNode | null = null;
  childNodes: ShimNode[] = [];
  nodeType = 3;
  data: string;
  constructor(document_: ShimDocument, data: string) {
    this.ownerDocument = document_;
    this.data = data;
  }
  get nextSibling(): ShimNode | null {
    return siblingAfter(this);
  }
  get textContent(): string {
    return this.data;
  }
  set textContent(value: string) {
    this.data = String(value);
  }
}

class ShimElement implements ShimNode {
  ownerDocument: ShimDocument;
  parentNode: ShimNode | null = null;
  childNodes: ShimNode[] = [];
  nodeType = 1;
  namespaceURI: string;
  localName: string;
  nodeName: string;
  attributes = new Map<string, string>();
  style: StyleDeclaration;
  _listeners: Record<string, unknown> = {};
  constructor(document_: ShimDocument, namespace: string, localName: string) {
    this.ownerDocument = document_;
    this.namespaceURI = namespace;
    this.localName = localName;
    this.nodeName = localName.toUpperCase();
    this.style = createStyle();
  }
  get children(): ShimNode[] {
    return this.childNodes.filter((node) => node.nodeType === 1);
  }
  get firstChild(): ShimNode | null {
    return this.childNodes[0] ?? null;
  }
  get nextSibling(): ShimNode | null {
    return siblingAfter(this);
  }
  appendChild(child: ShimNode): ShimNode {
    return this.insertBefore(child, null);
  }
  insertBefore(child: ShimNode, before: ShimNode | null): ShimNode {
    if (child.parentNode !== null) (child.parentNode as unknown as { removeChild(node: ShimNode): void }).removeChild(child);
    const index = before === null ? -1 : this.childNodes.indexOf(before);
    if (index < 0) this.childNodes.push(child);
    else this.childNodes.splice(index, 0, child);
    child.parentNode = this;
    return child;
  }
  removeChild(child: ShimNode): ShimNode {
    const index = this.childNodes.indexOf(child);
    if (index >= 0) this.childNodes.splice(index, 1);
    child.parentNode = null;
    return child;
  }
  setAttribute(name: string, value: unknown): void {
    this.attributes.set(name, String(value));
  }
  getAttribute(name: string): string | null {
    return this.attributes.has(name) ? (this.attributes.get(name) as string) : null;
  }
  removeAttribute(name: string): void {
    this.attributes.delete(name);
  }
  hasAttribute(name: string): boolean {
    return this.attributes.has(name);
  }
  addEventListener(): void {
    // Static render: listeners are accepted and never dispatched.
  }
  removeEventListener(): void {
    // Static render: nothing to detach.
  }
  focus(): void {
    // Static render: focus does not exist.
  }
}

function siblingAfter(node: ShimNode): ShimNode | null {
  const parent = node.parentNode;
  if (parent === null) return null;
  const index = parent.childNodes.indexOf(node);
  return index >= 0 ? (parent.childNodes[index + 1] ?? null) : null;
}

/** The reflected DOM properties DS components set through `dom[prop] = value`. */
const REFLECTED: Record<string, { attribute: string; boolean?: boolean }> = {
  className: { attribute: "class" },
  htmlFor: { attribute: "for" },
  id: { attribute: "id" },
  title: { attribute: "title" },
  alt: { attribute: "alt" },
  src: { attribute: "src" },
  name: { attribute: "name" },
  type: { attribute: "type" },
  value: { attribute: "value" },
  placeholder: { attribute: "placeholder" },
  dir: { attribute: "dir" },
  lang: { attribute: "lang" },
  checked: { attribute: "checked", boolean: true },
  disabled: { attribute: "disabled", boolean: true },
  selected: { attribute: "selected", boolean: true },
  hidden: { attribute: "hidden", boolean: true },
};

function installReflected(): void {
  for (const [property, target] of Object.entries(REFLECTED)) {
    if (Object.prototype.hasOwnProperty.call(ShimElement.prototype, property)) continue;
    Object.defineProperty(ShimElement.prototype, property, {
      configurable: true,
      get(this: ShimElement): string | boolean | undefined {
        const value = this.attributes.get(target.attribute);
        if (target.boolean) return value !== undefined;
        return value;
      },
      set(this: ShimElement, value: unknown): void {
        if (target.boolean) {
          if (value) this.attributes.set(target.attribute, "");
          else this.attributes.delete(target.attribute);
          return;
        }
        if (value === null || value === undefined) this.attributes.delete(target.attribute);
        else this.attributes.set(target.attribute, String(value));
      },
    });
  }
}
installReflected();

export interface StyleDeclaration {
  cssText: string;
  setProperty(name: string, value: string): void;
  removeProperty(name: string): void;
}

function createStyle(): StyleDeclaration {
  const properties = new Map<string, string>();
  const target = {
    setProperty(name: string, value: string): void {
      properties.set(name, String(value));
    },
    removeProperty(name: string): void {
      properties.delete(name);
    },
  };
  return new Proxy(target, {
    get(object, property) {
      if (property === "cssText") {
        return [...properties.entries()].map(([name, value]) => `${name}: ${value}`).join("; ");
      }
      if (property === "setProperty") return object.setProperty;
      if (property === "removeProperty") return object.removeProperty;
      return properties.get(String(property));
    },
    set(object, property, value) {
      if (property === "cssText") {
        properties.clear();
        for (const part of String(value).split(";")) {
          const separator = part.indexOf(":");
          if (separator > 0) properties.set(part.slice(0, separator).trim(), part.slice(separator + 1).trim());
        }
        return true;
      }
      const name = String(property).startsWith("--")
        ? String(property)
        : String(property).replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`);
      if (value === null || value === undefined || value === "") properties.delete(name);
      else properties.set(name, String(value));
      return true;
    },
    has(object, property) {
      return property === "cssText" || property === "setProperty" || property === "removeProperty" || typeof property === "string";
    },
  }) as StyleDeclaration;
}

export interface ShimDocument {
  createElement(localName: string): ShimElement;
  createElementNS(namespace: string, localName: string): ShimElement;
  createTextNode(data: string): ShimText;
  documentElement: ShimElement;
  head: ShimElement;
  body: ShimElement;
  querySelector(): null;
}

export function createDocument(): ShimDocument {
  const document_ = {
    createElement: (localName: string) => new ShimElement(document_, HTML_NAMESPACE, localName),
    createElementNS: (namespace: string, localName: string) => new ShimElement(document_, namespace, localName),
    createTextNode: (data: string) => new ShimText(document_, data),
  } as unknown as ShimDocument;
  document_.documentElement = document_.createElement("html");
  document_.head = document_.createElement("head");
  document_.body = document_.createElement("body");
  document_.documentElement.appendChild(document_.head);
  document_.documentElement.appendChild(document_.body);
  document_.querySelector = () => null;
  return document_;
}

/** Install the shim as the ambient DOM for the duration of one render. */
export function withShimDocument<T>(render: (document: ShimDocument) => T): T {
  const scope = globalThis as unknown as { document?: unknown; requestAnimationFrame?: unknown };
  const previousDocument = scope.document;
  const previousFrame = scope.requestAnimationFrame;
  const document_ = createDocument();
  scope.document = document_;
  let frame = 0;
  scope.requestAnimationFrame = () => {
    frame += 1;
    return frame;
  };
  try {
    return render(document_);
  } finally {
    if (previousDocument === undefined) delete scope.document;
    else scope.document = previousDocument;
    if (previousFrame === undefined) delete scope.requestAnimationFrame;
    else scope.requestAnimationFrame = previousFrame;
  }
}

export type { ShimElement, ShimText };
