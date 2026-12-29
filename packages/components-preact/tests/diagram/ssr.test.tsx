// @vitest-environment node
/**
 * Server render. `preact-render-to-string` is not a dependency of this
 * repository, so Preact's own diff runs here against a document of a few lines
 * that only creates and stores nodes, with effects skipped (`options.__s`, the
 * switch `preact-render-to-string` sets). There is no `window`, no observer
 * and no `getComputedStyle`: any DOM read during render throws.
 */
import { options, render, type VNode } from "preact";
import { expect, it } from "vitest";
import { legendWordLocales, legendWordsCases } from "../../../diagram-canvas/test-support/legendWordsFixture.js";
import { DiagramSceneFigure } from "../../src/index.js";
import { scenes } from "./scenes.js";

class ServerNode {
  nodeType = 1;
  childNodes: ServerNode[] = [];
  parentNode: ServerNode | null = null;
  attributes: Record<string, string> = {};
  style: Record<string, unknown> = { setProperty(name: string, value: string) { (this as Record<string, unknown>)[name] = value; } };
  innerHTML = "";
  data = "";
  constructor(readonly localName: string, readonly namespaceURI: string | null = null) {}
  get firstChild() { return this.childNodes[0] ?? null; }
  get nextSibling() { return this.parentNode?.childNodes[this.parentNode.childNodes.indexOf(this) + 1] ?? null; }
  setAttribute(name: string, value: unknown) { this.attributes[name] = String(value); }
  removeAttribute(name: string) { delete this.attributes[name]; }
  addEventListener() {}
  insertBefore(node: ServerNode, before: ServerNode | null) {
    node.parentNode = this;
    this.childNodes.splice(before === null ? this.childNodes.length : this.childNodes.indexOf(before), 0, node);
    return node;
  }
  all(): ServerNode[] { return [this, ...this.childNodes.flatMap((child) => child.all())]; }
}

function renderOnServer(vnode: VNode) {
  const root = new ServerNode("div", "http://www.w3.org/1999/xhtml");
  const hooks = options as { __s?: boolean };
  const scope = globalThis as { document?: unknown };
  hooks.__s = true;
  scope.document = {
    createElementNS: (namespace: string, name: string) => new ServerNode(name, namespace),
    createTextNode: (data: string) => Object.assign(new ServerNode("#text"), { nodeType: 3, data }),
  };
  try {
    render(vnode, root as unknown as Element);
  } finally {
    hooks.__s = false;
    delete scope.document;
  }
  return root.all();
}

for (const locale of legendWordLocales) {
  it.each(legendWordsCases(locale))(`${locale} Preact: $name`, ({ props, rows, authored }) => {
    const nodes = renderOnServer(<DiagramSceneFigure {...props} />);
    const legend = nodes.find((node) => (authored ? "data-authored-legend" : "data-scene-legend") in node.attributes);
    const text = (node: ServerNode) => node.all().map((child) => child.data).join("");
    expect(legend?.all().filter((node) => node.attributes.class === "st-diagramSceneFigure-legendLabel").map(text) ?? []).toEqual(rows);
    expect(Boolean(legend)).toBe(rows.length > 0);
    if (authored) {
      const category = nodes.find((node) => node.attributes.class?.includes("st-diagramSceneFigure-legendKeyText"));
      expect(category && text(category)).toBe("Core Services");
      expect(nodes.some((node) => "data-scene-legend" in node.attributes)).toBe(false);
    }
  });
}

it.each(["request", "governance", "archimate organization"])("%s: renders the laid-out scene without a browser", (name) => {
  expect(typeof window).toBe("undefined");
  const nodes = renderOnServer(<DiagramSceneFigure {...scenes[name]} title="Scene" />);
  const boxes = nodes.filter((node) => node.attributes["data-scene-occurrence"] !== undefined);
  expect(boxes.length).toBeGreaterThan(0);
  for (const { style } of boxes) expect(style["left"]).toMatch(/^-?[\d.]+px$/);
  expect(nodes.some((node) => node.attributes["aria-expanded"] === "false")).toBe(true);
  expect(nodes.find((node) => node.localName === "figure")?.attributes["data-scene-refused"]).toBeUndefined();
});

it("uses the host locale and the portrait glyph on the server", () => {
  const nodes = renderOnServer(<DiagramSceneFigure {...scenes.request} hostLocale="fr_CA" labels={{ portrait: true }} />);
  expect(nodes.find(node => node.localName === "figure")?.attributes.lang).toBe("fr");
  expect(nodes.some(node => node.attributes["aria-label"] === "Zoom avant")).toBe(true);
  expect(nodes.some(node => node.attributes.class?.includes("lucide-smartphone"))).toBe(true);
});

it("refuses an unsupported profile before rendering a portrait control", () => {
  const document = { ...scenes.request.document, profileRefs: ["erd@1" as const] };
  const nodes = renderOnServer(<DiagramSceneFigure {...scenes.request} document={document} labels={{ portrait: true }} />);
  expect(nodes.find(node => node.localName === "figure")?.attributes["data-scene-refused"]).toBe("unsupported-profile");
  expect(nodes.some(node => node.attributes.class?.includes("st-diagramSceneFigure-portrait"))).toBe(false);
});
