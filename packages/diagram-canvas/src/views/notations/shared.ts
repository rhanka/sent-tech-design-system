import { segmentDistance } from "../../geometry.js";
// What every adapter shares: the arrow builder, the pictograms and small geometry helpers.
import { CONNECTOR_HEAD_SPECS, resolveConnectorHead } from "../../layout/connectorHead.js";
import { connectorPath } from "../../presentation/connectorPath.js";
import { DIAGRAM_GLYPH_BASE, getDiagramGlyph } from "../../presentation/registry.js";
import { LINK_STROKE } from "../../presentation/connectorStyle.js";
import { renderErdMarkerSvg } from "../../presentation/erd.js";
import type { ArrowPlan, Attrs, Card, HeadKind, LinkStyle, RoutedLink, Shape, Vec } from "../model.js";
import { archimateMarkerPath } from "../archimate-types.js";

export const TEXT = "var(--st-semantic-text-primary, #0f172a)";
export const TEXT_MUTED = "var(--st-semantic-text-secondary, #475569)";
export const RAISED = "var(--st-semantic-surface-raised, #ffffff)";
export const SUBTLE = "var(--st-semantic-surface-subtle, #f8fafc)";
export const BORDER = "var(--st-semantic-border-strong, #94a3b8)";
export const HAIRLINE = "var(--st-semantic-border-subtle, #e2e8f0)";
export { LINK_STROKE };

export const rect = (x: number, y: number, width: number, height: number, attrs: Attrs = {}): Shape => ({ tag: "rect", attrs: { x, y, width, height, ...attrs } });
export const path = (d: string, attrs: Attrs = {}): Shape => ({ tag: "path", attrs: { d, ...attrs } });
export const rule = (x1: number, y1: number, x2: number, y2: number, stroke = HAIRLINE): Shape =>
  ({ tag: "line", attrs: { x1, x2, y1, y2, stroke, "stroke-width": 1, "vector-effect": "non-scaling-stroke" } });

export function typeGlyph(name: string, x: number, y: number, size: number, ink = TEXT): Shape | undefined {
  const d = archimateMarkerPath(name);
  if (!d) return undefined;
  return { tag: "g", attrs: {
    "data-archimate-type": name, transform: `translate(${x} ${y}) scale(${size / 16})`, "aria-hidden": "true",
  }, children: [path(d, { fill: "none", stroke: ink, "stroke-width": 1.25, "stroke-linecap": "round", "stroke-linejoin": "round" })] };
}

/** The design-system pictogram, in a box of any size. */
export function glyphShape(name: string, x: number, y: number, size: number): Shape | undefined {
  const glyph = getDiagramGlyph(name) ?? getDiagramGlyph("base");
  if (glyph === undefined) return undefined;
  const line = glyph.darkLine === true
    ? "var(--st-component-diagramIcon-lineDarkStroke, var(--st-semantic-feedback-info))"
    : "var(--st-component-diagramIcon-lineStroke, var(--st-semantic-surface-raised))";
  return {
    tag: "g",
    attrs: { "data-icon": name, transform: `translate(${x} ${y}) scale(${size / 64})`, "aria-hidden": "true" },
    children: [
      path(DIAGRAM_GLYPH_BASE, { fill: "var(--st-component-diagramIcon-baseFill, color-mix(in srgb, var(--st-semantic-feedback-info) 18%, var(--st-semantic-surface-raised)))" }),
      path(glyph.face, { fill: "var(--st-component-diagramIcon-faceFill, color-mix(in srgb, var(--st-semantic-feedback-info) 75%, var(--st-semantic-surface-raised)))", stroke: "var(--st-component-diagramIcon-faceStroke, var(--st-semantic-feedback-info))", "stroke-width": 1.5, "stroke-linejoin": "round" }),
      ...(glyph.line === undefined ? [] : [path(glyph.line, { fill: "none", stroke: line, "stroke-width": 2.5, "stroke-linecap": "round", "stroke-linejoin": "round" })]),
    ],
  };
}

/** The icon of a type, when the author gives none: a card always says what it is. */
const ICON_OF: Readonly<Record<string, string>> = {
  pool: "workstation", lane: "people", stage: "map", zone: "cloud", group: "cluster", "event-start": "release", "event-end": "check", "event-catch": "release", "event-throw": "release", "event-boundary": "release",
  task: "check", "user-task": "user", "service-task": "api", "send-task": "map", "receive-task": "map", "manual-task": "base", "script-task": "document", "rule-task": "graph", call: "join", subprocess: "cluster", transaction: "cluster",
  choice: "graph", parallel: "join", inclusive: "join", "event-gateway": "join", complex: "join", data: "document", "data-input": "document", "data-output": "document", document: "document", annotation: "document", store: "postgres", component: "base",
};
export const marked = (card: Card): Card => (card.marker || !ICON_OF[card.type] || card.pins?.native ? card : { ...card, marker: { kind: "icon", name: ICON_OF[card.type]! } });

export const titleOf = (card: Card): string => card.title;

/** Initials in a disc: the marker of a person, in any notation that shows a marker. */
export const avatarShape = (initials: string, x: number, y: number, size: number, tone: string | undefined): Shape => ({
  tag: "g", attrs: { "data-icon": "avatar", "aria-hidden": "true" }, children: [
    { tag: "circle", attrs: { cx: x + size / 2, cy: y + size / 2, r: size / 2 - 1, fill: SUBTLE, stroke: tone ?? BORDER, "stroke-width": 2 } },
    { tag: "text", attrs: { x: x + size / 2, y: y + size / 2 + size * 0.14, "font-size": Math.round(size * 0.4), "font-weight": 700, "text-anchor": "middle", fill: TEXT }, content: initials },
  ],
});

const unit = (from: Vec, to: Vec): Vec => {
  const length = segmentDistance(to, from) || 1;
  return { x: (to.x - from.x) / length, y: (to.y - from.y) / length };
};
const at = (tip: Vec, u: Vec, back: number, side: number): string => `${+(tip.x - u.x * back - u.y * side).toFixed(2)} ${+(tip.y - u.y * back + u.x * side).toFixed(2)}`;

/** One head at `tip`, pointing along `u`. `trim` is how far the shaft stops before the tip. */
function head(kind: HeadKind, tip: Vec, u: Vec, style: LinkStyle): { readonly shape?: Shape; readonly trim: number } {
  const w = style.head ?? style.width, line = style.width;
  if (kind.startsWith("erd:")) return { shape: { tag: "g", attrs: { "data-crow": kind.slice(4), color: style.stroke }, children: parseShapes(renderErdMarkerSvg(kind.slice(4) as never, tip, { x: -u.x, y: -u.y })) }, trim: 0 };
  switch (kind) {
    case "arrow-notched": {
      const l = 7 * w, h = 3.5 * w;
      return { shape: path(`M${at(tip, u, 0, 0)}L${at(tip, u, l, h)}L${at(tip, u, 0.75 * l, 0)}L${at(tip, u, l, -h)}Z`, { fill: style.stroke }), trim: 0.7 * l };
    }
    case "arrow-open": {
      const l = 6 * w, h = 3.4 * w;
      return { shape: path(`M${at(tip, u, l, h)}L${at(tip, u, w * 0.6, 0)}L${at(tip, u, l, -h)}`, { fill: "none", stroke: style.stroke, "stroke-width": w, "stroke-linecap": "round", "stroke-linejoin": "round" }), trim: w * 0.6 };
    }
    case "arrow-hollow": {
      const l = 7 * w, h = 3.5 * w;
      return { shape: path(`M${at(tip, u, w * 0.6, 0)}L${at(tip, u, l, h)}L${at(tip, u, l, -h)}Z`, { fill: RAISED, stroke: style.stroke, "stroke-width": line * 0.9, "stroke-linejoin": "round" }), trim: l };
    }
    case "circle-hollow": {
      const r = 3 * w;
      return { shape: { tag: "circle", attrs: { cx: +(tip.x - u.x * r).toFixed(2), cy: +(tip.y - u.y * r).toFixed(2), r: r - line * 0.45, fill: RAISED, stroke: style.stroke, "stroke-width": line * 0.9 } }, trim: 2 * r - line * 0.4 };
    }
    case "diamond-hollow": case "diamond-filled": {
      const l = 8 * w, h = 2.6 * w;
      return { shape: path(`M${at(tip, u, w * 0.5, 0)}L${at(tip, u, l / 2, h)}L${at(tip, u, l, 0)}L${at(tip, u, l / 2, -h)}Z`, { fill: kind === "diamond-filled" ? style.stroke : RAISED, stroke: style.stroke, "stroke-width": w * 0.9, "stroke-linejoin": "round" }), trim: l };
    }
    case "slash":
      return { shape: path(`M${at(tip, u, 5 * w, 3.4 * w)}L${at(tip, u, 9 * w, -3.4 * w)}`, { fill: "none", stroke: style.stroke, "stroke-width": w }), trim: 0 };
    default: return { trim: 0 };
  }
}

/** The one arrow: the engine path, trimmed at its heads. The notation only gave the style. */
export function drawArrow({ points }: RoutedLink, style: LinkStyle): ArrowPlan {
  if (points.length < 2) return { shaft: [], heads: [] };
  const heads: Shape[] = [];
  let route = [...points];
  let trim = 0;
  if (style.start !== undefined && style.start !== "none") {
    const u = unit(route[1]!, route[0]!);
    const first = head(style.start, route[0]!, u, style);
    if (first.shape) heads.push(first.shape);
    route = [{ x: route[0]!.x - u.x * first.trim, y: route[0]!.y - u.y * first.trim }, ...route.slice(1)];
  }
  if (style.end === "arrow") {
    // The atlas head is the engine's own, at the weight of the line.
    const spec = resolveConnectorHead({ points: route, cssSpec: CONNECTOR_HEAD_SPECS.default, cornerRadius: style.radius, clearanceZoom: 1, worldStroke: style.width });
    if (spec) { heads.push(path(spec.path, { fill: style.stroke })); trim = spec.pullbackWorld; }
  } else if (style.end !== undefined && style.end !== "none") {
    const last = head(style.end, route.at(-1)!, unit(route.at(-2)!, route.at(-1)!), style);
    if (last.shape) heads.push(last.shape);
    trim = last.trim;
  }
  const d = connectorPath(route, style.radius, trim);
  return {
    shaft: [path(d, { fill: "none", stroke: style.stroke, "stroke-width": style.width, "stroke-linejoin": "round", "stroke-dasharray": style.dash, "stroke-linecap": style.cap })],
    heads,
  };
}

export const drawArrows = (links: readonly RoutedLink[], styleOf: (routed: RoutedLink) => LinkStyle): ReadonlyMap<string, ArrowPlan> =>
  new Map(links.map((routed) => { const style = styleOf(routed); return [routed.link.id, drawArrow(routed, routed.heads === "none" ? { ...style, start: "none", end: "none", dash: undefined } : routed.heads === "start" ? { ...style, end: "none" } : style)]; }));

/** Bridge for the existing, trusted ERD and Sparx fragments only. */
const plain = (value: string) => value.replaceAll("&quot;", '"').replaceAll("&lt;", "<").replaceAll("&gt;", ">").replaceAll("&amp;", "&");
export function parseShapes(markup: string): Shape[] {
  interface Open { children: Shape[]; content?: string }
  const root: Open = { children: [] };
  const stack: Open[] = [root];
  for (const match of markup.matchAll(/<(\/?)([a-zA-Z]+)((?:\s+[\w:-]+="[^"]*")*)\s*(\/?)>([^<]*)/g)) {
    const [, close, tag, raw, self, after] = match;
    if (close === "/") { stack.pop(); continue; }
    const values: Record<string, string> = {};
    for (const [, key, value] of raw!.matchAll(/([\w:-]+)="([^"]*)"/g)) values[key!] = plain(value!);
    const shape = { tag: tag as Shape["tag"], attrs: values, ...(self === "/" ? {} : { children: [] as Shape[], ...(after === "" ? {} : { content: plain(after!) }) }) };
    stack.at(-1)!.children.push(shape);
    if (self !== "/") stack.push(shape as Open);
  }
  return root.children;
}
/** Tone names an author may give to a card, a dot or a bar. */
export const toneInk = (tone: string | undefined): string | undefined => {
  const n = /^category([1-8])$/.exec(tone ?? "")?.[1];
  return n === undefined ? undefined : `var(--st-semantic-data-category${n}, #4e79a7)`;
};
