/**
 * Deterministic HTML serialization of a shim tree.
 *
 * Attribute order is the insertion order of the diff, which is stable for a
 * given component tree. Values are escaped once, here: the document can never
 * reach the output as markup, which is what makes "text stays inert" a property
 * of the serializer rather than a promise of each adapter.
 */

import type { ShimNode } from "./dom.js";

const VOID_ELEMENTS = new Set([
  "area",
  "base",
  "br",
  "col",
  "embed",
  "hr",
  "img",
  "input",
  "link",
  "meta",
  "source",
  "track",
  "wbr",
]);

const ESCAPES: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" };

export function escapeHtml(text: string): string {
  return text.replace(/[&<>"]/g, (character) => ESCAPES[character] as string);
}

export function serializeChildren(node: ShimNode): string {
  return node.childNodes.map(serializeNode).join("");
}

export function serializeNode(node: ShimNode): string {
  if (node.nodeType === 3) return escapeHtml((node as unknown as { data: string }).data);
  const element = node as unknown as {
    namespaceURI: string;
    localName: string;
    attributes: Map<string, string>;
    style: { cssText: string };
    childNodes: ShimNode[];
  };
  const tag = element.localName;
  let attributes = "";
  for (const [name, value] of element.attributes) attributes += ` ${name}="${escapeHtml(value)}"`;
  const style = element.style.cssText;
  if (style !== "" && !element.attributes.has("style")) attributes += ` style="${escapeHtml(style)}"`;
  if (VOID_ELEMENTS.has(tag) && element.namespaceURI === "http://www.w3.org/1999/xhtml") return `<${tag}${attributes}>`;
  return `<${tag}${attributes}>${element.childNodes.map(serializeNode).join("")}</${tag}>`;
}
