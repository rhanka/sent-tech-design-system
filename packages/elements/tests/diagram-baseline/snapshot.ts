/** Canonical text of a mounted figure: what a host, a reader or a style sheet can observe. */

const SCOPE_CLASS = /^svelte-[a-z0-9]+$/;

/** Computed properties compared in a real browser: every colour, stroke, font and box property a card or an edge uses. */
const STYLE_PROPERTIES = [
  "display", "position", "visibility", "opacity", "overflow", "z-index", "cursor", "pointer-events", "transform",
  "color", "background-color", "background-image", "fill", "fill-opacity", "stroke", "stroke-width", "stroke-dasharray", "stroke-linejoin", "stroke-linecap", "vector-effect",
  "border-top-color", "border-right-color", "border-bottom-color", "border-left-color",
  "border-top-width", "border-right-width", "border-bottom-width", "border-left-width", "border-top-style", "border-left-style", "border-top-left-radius",
  "outline-style", "outline-width", "outline-color", "box-shadow", "padding-top", "padding-right", "padding-bottom", "padding-left", "margin-top", "margin-left",
  "font-family", "font-size", "font-weight", "line-height", "letter-spacing", "text-align", "text-anchor", "text-transform", "white-space",
] as const;

const round = (value: number) => Math.round(value * 100) / 100;

/** Generated ids become ordinals: their values depend on the framework, their links must not change. */
function idMap(root: Element): (value: string) => string {
  const ids = [root, ...root.querySelectorAll("[id]")].map((element) => element.id).filter((id) => id !== "");
  const names = new Map([...new Set(ids)].map((id, index) => [id, `#${index}`]));
  return (value) => names.get(value) ?? value.replace(/url\((["']?)#([^)"']+)\1\)/g, (whole, _quote, id: string) => names.has(id) ? `url(${names.get(id)})` : whole);
}

export interface SnapshotOptions { readonly rendered?: boolean }

export function snapshotFigure(root: Element, options: SnapshotOptions = {}): string {
  const rename = idMap(root);
  const origin = root.getBoundingClientRect();
  const lines: string[] = [];
  const visit = (element: Element, depth: number): void => {
    const attributes = [...element.attributes].flatMap(({ name, value }) => {
      if (name.startsWith("data-v-")) return [];
      if (name === "class") {
        const classes = value.split(/\s+/).filter((token) => token !== "" && !SCOPE_CLASS.test(token)).join(" ");
        return classes === "" ? [] : [`class="${classes}"`];
      }
      return [`${name}="${value.split(" ").map(rename).join(" ")}"`];
    }).sort();
    const parts = [`${element.namespaceURI === "http://www.w3.org/2000/svg" ? "svg:" : ""}${element.localName}`, ...attributes];
    if (options.rendered) {
      const rect = element.getBoundingClientRect();
      parts.push(`@${round(rect.x - origin.x)},${round(rect.y - origin.y)},${round(rect.width)},${round(rect.height)}`);
      const style = getComputedStyle(element);
      parts.push(`{${STYLE_PROPERTIES.map((name) => rename(style.getPropertyValue(name))).join("|")}}`);
      if (element.matches("button")) {
        const hit = getComputedStyle(element, "::before");
        parts.push(`{before|${["content", "width", "height", "min-width", "min-height", "transform"].map((name) => hit.getPropertyValue(name)).join("|")}}`);
      }
    }
    lines.push(`${" ".repeat(depth)}${parts.join(" ")}`);
    let text = "";
    const flush = () => { if (text !== "") lines.push(`${" ".repeat(depth + 1)}${JSON.stringify(text)}`); text = ""; };
    for (const child of element.childNodes) {
      if (child.nodeType === 3) text += child.nodeValue ?? "";
      else if (child.nodeType === 1) { flush(); visit(child as Element, depth + 1); }
    }
    flush();
  };
  visit(root, 0);
  return lines.join("\n");
}
