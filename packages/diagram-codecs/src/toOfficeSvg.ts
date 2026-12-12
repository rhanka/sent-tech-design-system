/**
 * Office-safe SVG export of one resolved scene (`OFFICE-VECTOR-1`, lot 1).
 *
 * Microsoft Office 365 and LibreOffice do not implement the CSS an SVG export
 * usually relies on: `var()` stays unresolved in a presentation attribute, a
 * `<style>` block is dropped on import, `<marker>` arrowheads are the first
 * thing lost when the picture is converted to shapes. This module re-emits the
 * scene as plain SVG 1.1 — every colour a concrete value, every arrowhead an
 * explicit filled path, every text run a `<text>` with an explicit font — and
 * carries the engram manifest so `fromOfficeSvg` can recognise the document
 * after an Office round trip.
 *
 * Pure-string, DOM-free: the input is the `SceneModel` of
 * `@sentropic/diagram-canvas` and the output is one string. The card anatomy
 * below mirrors the frozen kit metrics (`diagramCardModel`); the export only
 * needs their geometry, never their layout engine.
 */

import { connectorDashArray, DEFAULT_EDGE_CORNER_RADIUS } from "@sentropic/diagram-canvas/diagram-render";
import type {
  SceneEdgeModel,
  SceneLabelModel,
  SceneModel,
  SceneNodeModel,
} from "@sentropic/diagram-canvas/diagramSceneModel";

/** Version tag of the `<metadata>` manifest. */
export const OFFICE_SVG_SCHEMA = "sentropic.diagram-vector/1";
/** `profile` of the manifest: this is the Office-safe vector profile, not the live scene SVG. */
export const OFFICE_SVG_PROFILE = "office-svg";

/** The engram element vocabulary this export writes. */
export type OfficeElementKind =
  | "zone"
  | "card"
  | "folded-card"
  | "legend-swatch"
  | "legend-text"
  | "edge"
  | "edge-poly"
  | "edge-label";

/** Axis-aligned box of one element, in scene coordinates. */
export interface OfficeRect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/** One element of the manifest: what `fromOfficeSvg` compares against. */
export interface OfficeManifestElement {
  readonly id: string;
  readonly kind: OfficeElementKind;
  readonly bbox: OfficeRect;
}

/** The JSON manifest written verbatim into `<metadata>`. */
export interface OfficeManifest {
  readonly schema: typeof OFFICE_SVG_SCHEMA;
  readonly profile: string;
  /** sha256 of the canonical document JSON (`canonicalSceneJson`), or empty when unknown. */
  readonly documentDigest: string;
  /** Engram revision handed in by the caller, written back as-is. */
  readonly revision: string | number;
  readonly elements: readonly OfficeManifestElement[];
}

/** Everything `fromOfficeSvg` needs to diff a round-tripped file. */
export interface OfficeBaseline {
  readonly digest: string;
  readonly revision: string | number;
  readonly elements: readonly OfficeManifestElement[];
}

/** Options for {@link toOfficeSvg}. */
export interface ToOfficeSvgOptions {
  /** Engram document digest (sha256 of the canonical document JSON); written into the manifest. */
  readonly documentDigest?: string;
  /** Engram revision written into the manifest and readable back as-is. */
  readonly revision?: string | number;
  /** Active theme tokens (`--st-…` -> value); a token absent here resolves to its fallback. */
  readonly tokens?: Readonly<Record<string, string>>;
  /** Page size: `"fit"` keeps the scene bounds (default), the others pad to that ratio. */
  readonly page?: "fit" | "16:9" | "16:10" | "4:3";
  /** Font stack of the theme; Arial and sans-serif are always appended. */
  readonly fontFamily?: string;
  /** Width of the emitted `width` attribute in px (the viewBox is unchanged). */
  readonly width?: number;
  /** Accessible title of the picture (defaults to `"Diagram"`). */
  readonly title?: string;
}

/** Rendered Office-safe document and the baseline `fromOfficeSvg` diffs against. */
export interface OfficeSvgResult {
  readonly svg: string;
  readonly manifest: OfficeManifest;
  readonly baseline: OfficeBaseline;
}

/** One paint operation of an element group, in paint order. */
interface PaintOp {
  readonly op: "rect" | "text" | "line";
  readonly attrs: Readonly<Record<string, string>>;
  readonly content: string;
}

/** Text roles of the card anatomy, with the frozen kit metrics. */
const TEXT_METRICS = {
  kicker: { size: 22, weight: 400 },
  title: { size: 32, weight: 700 },
  body: { size: 24, weight: 400 },
  footer: { size: 24, weight: 700 },
} as const;

/** Character width of the frozen kit measurer, relative to the role font size. */
const CHAR_WIDTH_RATIO = 0.55;
/** Left inset of the card and zone text, and the accent-bar width. */
const TEXT_INSET = 12;
const ACCENT_WIDTH = 6;
const BORDER_WIDTH = 2;
/** Vertical room the text block keeps on top and bottom of a card. */
const TEXT_PADDING_Y = 16;

/** Aspect ratios a caller may request for the page. */
const PAGE_RATIOS: Readonly<Record<string, number>> = { "16:9": 16 / 9, "16:10": 16 / 10, "4:3": 4 / 3 };

/** Last-resort ink when a token has no value and no fallback. */
const INK_FALLBACK = "#172033";

/** Paint of the surrounding page, so a converted picture keeps an opaque frame. */
const PAGE_FILL = "#ffffff";

/** Thickness of the default arrowhead, in scene units (`ARROWHEAD_MARKER_GEOMETRY.arrow`). */
const ARROW_LENGTH = 10.9;
const ARROW_HALF_WIDTH = 5.5;

function escapeText(text: string): string {
  return text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
}

function escapeAttr(text: string): string {
  return escapeText(text).replaceAll('"', "&quot;");
}

/** Deterministic number formatting: two decimals, no trailing zeros. */
function num(value: number): string {
  const rounded = Math.round(value * 100) / 100;
  return String(rounded === 0 ? 0 : rounded);
}

function attrs(values: Readonly<Record<string, string | number | undefined>>): string {
  const parts: string[] = [];
  for (const key of Object.keys(values)) {
    const value = values[key];
    if (value === undefined || value === "") continue;
    parts.push(` ${key}="${typeof value === "number" ? num(value) : escapeAttr(value)}"`);
  }
  return parts.join("");
}

/**
 * Resolve every `var(--token, fallback)` of a CSS value to a concrete one.
 * Nested forms resolve inside out, so an Office renderer never meets a
 * `var()` it cannot read.
 */
export function resolveCssValue(value: string, tokens: Readonly<Record<string, string>> = {}): string {
  let current = value.trim();
  for (let pass = 0; pass < 8 && current.includes("var("); pass += 1) {
    const open = current.indexOf("var(");
    let depth = 0;
    let close = -1;
    for (let index = open; index < current.length; index += 1) {
      if (current[index] === "(") depth += 1;
      else if (current[index] === ")") {
        depth -= 1;
        if (depth === 0) {
          close = index;
          break;
        }
      }
    }
    if (close === -1) return current.slice(0, open).trim();
    const inner = current.slice(open + 4, close);
    let split = -1;
    let innerDepth = 0;
    for (let index = 0; index < inner.length; index += 1) {
      const char = inner[index];
      if (char === "(") innerDepth += 1;
      else if (char === ")") innerDepth -= 1;
      else if (char === "," && innerDepth === 0) {
        split = index;
        break;
      }
    }
    const name = (split === -1 ? inner : inner.slice(0, split)).trim();
    const fallback = split === -1 ? undefined : inner.slice(split + 1).trim();
    const replacement = tokens[name]?.trim() || fallback || INK_FALLBACK;
    current = `${current.slice(0, open)}${replacement}${current.slice(close + 1)}`;
  }
  return current.trim();
}

/** `#fff` -> `#ffffff`, so one colour always means one byte sequence. */
function normalizeColor(value: string): string {
  const match = /^#([0-9a-fA-F]{3})$/.exec(value);
  if (match === null) return value;
  const [r, g, b] = match[1]!;
  return `#${r}${r}${g}${g}${b}${b}`;
}

/** A fill or stroke Office accepts: `none`, a hex or named colour, an `rgb()` literal. */
function paint(value: string | undefined, tokens: Readonly<Record<string, string>>): string | undefined {
  if (value === undefined) return undefined;
  const resolved = resolveCssValue(value, tokens);
  if (resolved === "") return undefined;
  if (resolved === "none" || resolved === "transparent") return resolved;
  return resolved.startsWith("#") ? normalizeColor(resolved) : resolved;
}

/**
 * Canonical JSON of the parts of a scene a round trip must preserve: the
 * scene bounds and, per node, edge and label, its engram id and geometry.
 * Callers digest this string to fill `documentDigest`.
 */
export function canonicalSceneJson(scene: Pick<SceneModel, "nodes" | "edges" | "labels" | "bounds">): string {
  const round = (value: number): number => Math.round(value * 1000) / 1000;
  const box = (rect: OfficeRect): readonly number[] => [round(rect.x), round(rect.y), round(rect.width), round(rect.height)];
  return JSON.stringify({
    bounds: scene.bounds === undefined ? null : box(scene.bounds),
    nodes: scene.nodes.map((node) => [node.occurrence, node.kind, ...box(node.rect)]),
    edges: scene.edges.map((edge) => [edge.occurrence, edge.points.map((point) => [round(point.x), round(point.y)])]),
    labels: scene.labels.map((label) => [label.occurrence, ...box(label.box)]),
  });
}

/** Split a paint sequence into its operations; text content is kept verbatim. */
function parseOps(content: string): PaintOp[] {
  const ops: PaintOp[] = [];
  const opener = /<(rect|text|line)\b([^>]*?)(\/?)>/g;
  let match: RegExpExecArray | null;
  while ((match = opener.exec(content)) !== null) {
    const op = match[1] as PaintOp["op"];
    const opAttrs: Record<string, string> = {};
    for (const found of match[2]!.matchAll(/([A-Za-z_:][-A-Za-z0-9_:.]*)="([^"]*)"/g)) opAttrs[found[1]!] = found[2]!;
    let inner = "";
    if (match[3] !== "/") {
      const close = content.indexOf(`</${op}>`, opener.lastIndex);
      const end = close === -1 ? content.length : close;
      inner = content.slice(opener.lastIndex, end);
      opener.lastIndex = end + `</${op}>`.length;
    }
    ops.push({ op, attrs: opAttrs, content: inner });
  }
  return ops;
}

/** Rewrite one operation as an SVG 1.1 element with explicit font and colour. */
function emitOp(op: PaintOp, tokens: Readonly<Record<string, string>>, fontFamily: string): string {
  const fill = paint(op.attrs["fill"], tokens);
  const stroke = paint(op.attrs["stroke"], tokens);
  const dash = op.attrs["stroke-dasharray"] === undefined
    ? undefined
    : resolveCssValue(op.attrs["stroke-dasharray"], tokens);
  const ink = attrs({
    fill,
    stroke,
    "stroke-width": op.attrs["stroke-width"],
    "stroke-dasharray": dash,
    "stroke-linejoin": op.attrs["stroke-linejoin"],
    "stroke-linecap": op.attrs["stroke-linecap"],
    opacity: op.attrs["opacity"],
  });
  if (op.op === "rect") {
    return `<rect${attrs({
      x: op.attrs["x"],
      y: op.attrs["y"],
      width: op.attrs["width"],
      height: op.attrs["height"],
      rx: op.attrs["rx"],
    })}${ink}/>`;
  }
  if (op.op === "line") {
    return `<line${attrs({ x1: op.attrs["x1"], y1: op.attrs["y1"], x2: op.attrs["x2"], y2: op.attrs["y2"] })}${ink}/>`;
  }
  return `<text${attrs({
    x: op.attrs["x"],
    y: op.attrs["y"],
    "text-anchor": op.attrs["text-anchor"],
    "font-size": op.attrs["font-size"],
    "font-weight": op.attrs["font-weight"],
    "font-family": fontFamily,
  })}${ink}>${op.content}</text>`;
}

/** Text of a node, used as its `<desc>` (the object description LibreOffice keeps). */
function corpus(node: SceneNodeModel): string {
  const text = node.presentation?.text;
  if (text === undefined) return node.text;
  return [text.kicker, text.title, text.body, text.detail, text.subtitle, text.footer]
    .filter((part): part is string => part !== undefined && part !== "")
    .join(" · ");
}

/** Wrap a text into at most `maxLines` lines that fit `width` at the role's frozen metrics. */
function wrap(text: string, role: keyof typeof TEXT_METRICS, width: number, maxLines: number): string[] {
  const charWidth = TEXT_METRICS[role].size * CHAR_WIDTH_RATIO;
  const words = text.split(/\s+/).filter((word) => word !== "");
  const lines: string[] = [];
  let line = "";
  for (const word of words) {
    const candidate = line === "" ? word : `${line} ${word}`;
    if (line !== "" && candidate.length * charWidth > width && lines.length < maxLines - 1) {
      lines.push(line);
      line = word;
    } else {
      line = candidate;
    }
  }
  if (line !== "") lines.push(line);
  return lines;
}

/**
 * Paint the text block of a card or a folded zone: kicker, title, body and
 * footer, each a `<text>` with an explicit size, weight and family, and its
 * baseline placed on the role's frozen line box.
 */
function textBlock(
  node: SceneNodeModel,
  box: OfficeRect,
  tokens: Readonly<Record<string, string>>,
  fontFamily: string,
  inset: number,
): { ops: PaintOp[]; bottom: number } {
  const text = node.presentation?.text;
  const ink = paint("var(--st-component-diagramCard-text, #172033)", tokens) ?? INK_FALLBACK;
  const secondary = paint("var(--st-component-diagramCard-secondaryText, #475569)", tokens) ?? INK_FALLBACK;
  const available = Math.max(24, box.width - inset - TEXT_INSET * 2);
  const slots: { role: keyof typeof TEXT_METRICS; lines: readonly string[]; fill: string; anchor?: string }[] = [];
  const vertical: string[] = [];
  if (text?.kicker !== undefined && text.kicker !== "") {
    slots.push({ role: "kicker", lines: wrap(text.kicker, "kicker", available, 1), fill: secondary });
  }
  const title = text?.title ?? node.text;
  if (title !== "") slots.push({ role: "title", lines: wrap(title, "title", available, 2), fill: ink });
  for (const part of [text?.subtitle, text?.body, text?.detail]) {
    if (part === undefined || part === "") continue;
    if (text?.subtitle === part) vertical.push(part);
    else slots.push({ role: "body", lines: wrap(part, "body", available, 2), fill: ink });
  }
  if (text?.footer !== undefined && text.footer !== "") {
    slots.push({ role: "footer", lines: wrap(text.footer, "footer", available, 1), fill: ink });
  }
  const ops: PaintOp[] = [];
  let y = TEXT_PADDING_Y;
  for (const slot of slots) {
    const metrics = TEXT_METRICS[slot.role];
    for (const line of slot.lines) {
      ops.push({
        op: "text",
        attrs: {
          x: String(inset + TEXT_INSET),
          y: String(y + metrics.size),
          "text-anchor": "start",
          "font-size": String(metrics.size),
          "font-weight": String(metrics.weight),
          "font-family": fontFamily,
          fill: slot.fill,
        },
        content: escapeText(line),
      });
      y += Math.round(metrics.size * 1.3);
    }
  }
  // A zone paints its subtitle under the header; a card centres it in the body.
  if (vertical.length > 0) {
    const metrics = TEXT_METRICS.body;
    for (const line of vertical) {
      ops.push({
        op: "text",
        attrs: {
          x: String(box.width / 2),
          y: String(box.height / 2 + metrics.size * 0.35),
          "text-anchor": "middle",
          "font-size": String(metrics.size),
          "font-weight": String(metrics.weight),
          "font-family": fontFamily,
          fill: secondary,
        },
        content: escapeText(line),
      });
    }
  }
  return { ops, bottom: y };
}

/** Paint the surface of one node: frame or border, accent bar and text block. */
function paintNode(
  node: SceneNodeModel,
  tokens: Readonly<Record<string, string>>,
  fontFamily: string,
): PaintOp[] {
  const box = node.rect;
  const zone = node.kind === "zone" && !node.collapsed;
  const surface =
    paint(zone ? "var(--st-component-diagramZone-surface1, #ffffff)" : "var(--st-component-diagramCard-surface, #ffffff)", tokens) ??
    "#ffffff";
  const border = paint(node.tonePaint?.border ?? "var(--st-component-diagramCard-border, #64748b)", tokens) ?? "#64748b";
  const accent = paint(node.tonePaint?.accent ?? "var(--st-component-diagramCard-border, #64748b)", tokens) ?? "#64748b";
  const surfaceFill = node.collapsed || zone ? surface : node.tonePaint?.zoneSurface ?? surface;
  const ops: PaintOp[] = [];
  if (zone) {
    ops.push({
      op: "rect",
      attrs: {
        x: String(BORDER_WIDTH / 2),
        y: String(BORDER_WIDTH / 2),
        width: String(box.width - BORDER_WIDTH),
        height: String(box.height - BORDER_WIDTH),
        rx: String(DEFAULT_EDGE_CORNER_RADIUS),
        fill: surfaceFill,
        stroke: border,
        "stroke-width": String(BORDER_WIDTH),
      },
      content: "",
    });
    ops.push({
      op: "rect",
      attrs: { x: "0", y: "0", width: String(box.width), height: String(ACCENT_WIDTH), fill: accent },
      content: "",
    });
    const { ops: texts } = textBlock(node, box, tokens, fontFamily, 0);
    ops.push(...texts);
    return ops;
  }
  ops.push({
    op: "rect",
    attrs: {
      x: "1",
      y: "1",
      width: String(box.width - 2),
      height: String(box.height - 2),
      ...(node.collapsed ? { rx: String(DEFAULT_EDGE_CORNER_RADIUS) } : {}),
      fill: surfaceFill,
      stroke: border,
      "stroke-width": String(BORDER_WIDTH),
    },
    content: "",
  });
  ops.push({
    op: "rect",
    attrs: { x: "0", y: "0", width: String(ACCENT_WIDTH), height: String(box.height), fill: accent },
    content: "",
  });
  if (node.text === "" && node.presentation?.text.title === undefined) return ops;
  const { ops: texts } = textBlock(node, box, tokens, fontFamily, ACCENT_WIDTH);
  ops.push(...texts);
  return ops;
}

/** Ink of one edge, resolved from the connector tokens the scene SVG names. */
function edgeInk(edge: SceneEdgeModel, tokens: Readonly<Record<string, string>>): string {
  const value =
    edge.emphasis === "emphasis"
      ? "var(--st-component-diagramScene-linkEmphasisStroke, #001f33)"
      : edge.r7 === true
        ? "var(--st-component-diagramScene-linkStroke, #0f172a)"
        : "var(--st-component-diagramScene-edgeStroke, #64748b)";
  return paint(value, tokens) ?? INK_FALLBACK;
}

/** Width of one edge shaft, mirroring the scene SVG (r7 token ratio, else the frozen v1 pair). */
function edgeWidth(edge: SceneEdgeModel): number {
  if (edge.r7 !== true) return edge.arrowhead === "none" ? 3 : 2.5;
  if (edge.emphasis === "emphasis") return 5;
  return edge.arrowhead === "none" ? 3.5 : 3.5;
}

/** Last visible point of a polyline once the arrowhead pullback is trimmed. */
function trimmedEnd(points: readonly { readonly x: number; readonly y: number }[], trim: number) {
  const last = points[points.length - 1]!;
  const previous = points[points.length - 2];
  if (previous === undefined || trim <= 0) return last;
  const dx = last.x - previous.x;
  const dy = last.y - previous.y;
  const length = Math.hypot(dx, dy);
  if (length === 0) return last;
  return { x: last.x - (dx / length) * trim, y: last.y - (dy / length) * trim };
}

/**
 * The arrowhead of an edge as an explicit filled triangle, so no `<marker>` is
 * needed. `ARROWHEAD_MARKER_GEOMETRY.arrow` draws `M0 0L10 5L0 10Z` with
 * `refX="9"` on a 10.5-unit marker: its tip sits 1.9 units past the shaft end,
 * and the triangle below reproduces that silhouette at the tip.
 */
function arrowPath(
  tip: { readonly x: number; readonly y: number },
  from: { readonly x: number; readonly y: number },
  fill: string,
): string {
  const dx = tip.x - from.x;
  const dy = tip.y - from.y;
  const length = Math.hypot(dx, dy) || 1;
  const ux = dx / length;
  const uy = dy / length;
  const baseX = tip.x - ux * ARROW_LENGTH;
  const baseY = tip.y - uy * ARROW_LENGTH;
  const d =
    `M${num(tip.x)} ${num(tip.y)}` +
    `L${num(baseX - uy * ARROW_HALF_WIDTH)} ${num(baseY + ux * ARROW_HALF_WIDTH)}` +
    `L${num(baseX + uy * ARROW_HALF_WIDTH)} ${num(baseY - ux * ARROW_HALF_WIDTH)}Z`;
  return `<path${attrs({ d, fill })}/>`;
}

/** One edge: an explicit shaft `<polyline>` and an explicit filled arrowhead. */
function paintEdge(edge: SceneEdgeModel, tokens: Readonly<Record<string, string>>): string {
  const ink = edgeInk(edge, tokens);
  const end = trimmedEnd(edge.points, edge.head?.pullbackWorld ?? 0);
  const points = [...edge.points.slice(0, -1), end];
  const dash = connectorDashArray(edge.strokeStyle);
  const shaft = `<polyline${attrs({
    points: points.map((point) => `${num(point.x)},${num(point.y)}`).join(" "),
    fill: "none",
    stroke: ink,
    "stroke-width": edgeWidth(edge),
    "stroke-linejoin": "round",
    "stroke-linecap": "round",
    ...(dash === undefined ? {} : { "stroke-dasharray": dash }),
  })}/>`;
  const previous = points[points.length - 2];
  const showArrow = edge.markers === undefined && edge.directed !== true && edge.arrowhead !== "none";
  const arrow = showArrow && previous !== undefined ? arrowPath(end, previous, ink) : "";
  return shaft + arrow;
}

/** Engram kind of a painted node, in the closed lot-1 vocabulary. */
function elementKindOf(node: SceneNodeModel): OfficeElementKind {
  if (node.presentation?.form === "legend" || node.presentation?.form === "legend-key") {
    return node.text === "" ? "legend-swatch" : "legend-text";
  }
  if (node.kind === "zone") return node.collapsed ? "folded-card" : "zone";
  return "card";
}

/** Box of a painted edge: its shaft, which is the first shape of its group. */
function paintedEdge(edge: SceneEdgeModel): OfficeRect {
  const end = trimmedEnd(edge.points, edge.head?.pullbackWorld ?? 0);
  return polylineBox([...edge.points.slice(0, -1), end]);
}

/** Bounding box of a polyline, in scene coordinates. */
function polylineBox(points: readonly { readonly x: number; readonly y: number }[]): OfficeRect {
  const xs = points.map((point) => point.x);
  const ys = points.map((point) => point.y);
  const x = Math.min(...xs);
  const y = Math.min(...ys);
  return { x, y, width: Math.max(...xs) - x, height: Math.max(...ys) - y };
}

function roundBox(rect: OfficeRect): OfficeRect {
  return {
    x: Math.round(rect.x * 100) / 100,
    y: Math.round(rect.y * 100) / 100,
    width: Math.round(rect.width * 100) / 100,
    height: Math.round(rect.height * 100) / 100,
  };
}

/** `id` of the DOM group of an engram element: stable, XML-name safe, unique per id. */
export function officeGroupId(id: string): string {
  return `engram-${id.replace(/[^A-Za-z0-9_.-]/g, "_")}`;
}

/** Paint the operations of one group, positioned relative to its own origin. */
function positioned(ops: readonly PaintOp[], origin: { readonly x: number; readonly y: number }): PaintOp[] {
  return ops.map((op) => ({
    ...op,
    attrs: {
      ...op.attrs,
      ...(op.attrs["x"] === undefined ? {} : { x: num(Number(op.attrs["x"]) + origin.x) }),
      ...(op.attrs["y"] === undefined ? {} : { y: num(Number(op.attrs["y"]) + origin.y) }),
    },
  }));
}

/**
 * Render one `SceneModel` as an Office-safe SVG 1.1 document.
 *
 * The paint order is the scene's: frames, edges, boxes, labels, legend. Each
 * painted element is one `<g>` carrying the engram id (`id="engram-…"`),
 * `data-engram-kind`, and a `<title>`/`<desc>` holding that same id — the
 * object name and description LibreOffice keeps on import. The `<metadata>`
 * block holds the JSON manifest, so a round trip can be diffed against the
 * original document.
 */
export function toOfficeSvg(scene: SceneModel, options: ToOfficeSvgOptions = {}): OfficeSvgResult {
  const tokens = options.tokens ?? {};
  const themeFont = options.fontFamily === undefined ? undefined : resolveCssValue(options.fontFamily, tokens);
  const fontFamily = [themeFont, "Arial", "sans-serif"]
    .filter((font): font is string => font !== undefined && font !== "")
    .join(", ");
  const title = options.title ?? "Diagram";
  const labelByEdge = new Map<string, SceneLabelModel>();
  for (const label of scene.labels) labelByEdge.set(label.occurrence, label);

  const groups: string[] = [];
  const elements: OfficeManifestElement[] = [];
  const add = (id: string, kind: OfficeElementKind, box: OfficeRect, desc: string, body: string): void => {
    elements.push({ id, kind, bbox: roundBox(box) });
    groups.push(
      `<g${attrs({ id: officeGroupId(id), "data-engram-kind": kind })}>` +
        `<title>${escapeText(id)}</title><desc>${escapeText(desc)}</desc>${body}</g>`,
    );
  };
  const renderNode = (node: SceneNodeModel): void => {
    const ops = positioned(paintNode(node, tokens, fontFamily), node.rect);
    add(node.occurrence, elementKindOf(node), node.rect, corpus(node), ops.map((op) => emitOp(op, tokens, fontFamily)).join(""));
  };

  for (const node of scene.nodes.filter((candidate) => candidate.kind === "zone" && !candidate.collapsed)) renderNode(node);
  for (const edge of scene.edges) {
    const label = labelByEdge.get(edge.occurrence);
    add(
      edge.occurrence,
      "edge",
      paintedEdge(edge),
      label === undefined ? edge.occurrence : label.lines.join(" "),
      paintEdge(edge, tokens),
    );
  }
  for (const node of scene.nodes.filter((candidate) => !(candidate.kind === "zone" && !candidate.collapsed))) renderNode(node);

  const labelInk = paint("var(--st-component-diagramScene-labelText, #172033)", tokens) ?? INK_FALLBACK;
  const labelSurface = paint("var(--st-component-diagramScene-labelSurface, #ffffff)", tokens) ?? "#ffffff";
  const labelBorder = paint("var(--st-component-diagramScene-labelBorder, #cbd5e1)", tokens) ?? "#cbd5e1";
  const edgeByOccurrence = new Map(scene.edges.map((edge) => [edge.occurrence, edge]));
  for (const label of scene.labels) {
    const size = scene.overviewEdgeLabelSize ?? 18;
    // Owner r4: a link label's pill border takes the stroke width and ink of
    // its own link, as painted above. Bundle and ERD role labels keep the
    // neutral label border.
    const linkedEdge = label.bundle === undefined && label.erd !== true ? edgeByOccurrence.get(label.occurrence) : undefined;
    const body =
      `<rect${attrs({
        x: label.box.x,
        y: label.box.y,
        width: label.box.width,
        height: label.box.height,
        rx: scene.r7Connectors ? label.box.height / 2 : undefined,
        fill: labelSurface,
        stroke: linkedEdge === undefined ? labelBorder : edgeInk(linkedEdge, tokens),
        ...(linkedEdge === undefined ? {} : { "stroke-width": edgeWidth(linkedEdge) }),
      })}/>` +
      label.lines
        .map(
          (line, index) =>
            `<text${attrs({
              x: label.box.x + label.box.width / 2,
              y: label.box.y + label.box.height / 2 + size * 0.35 + index * size * 1.3,
              "text-anchor": "middle",
              "font-size": size,
              "font-family": fontFamily,
              fill: labelInk,
            })}>${escapeText(line)}</text>`,
        )
        .join("");
    add(`${label.occurrence}:label`, "edge-label", label.box, label.lines.join(" "), body);
  }

  const legend = scene.linkLegend;
  if (legend !== undefined) {
    const rect = legend.rect;
    const frame =
      `<rect${attrs({ x: rect.x, y: rect.y, width: rect.width, height: rect.height, rx: 12, fill: labelSurface, stroke: labelBorder })}/>` +
      `<text${attrs({
        x: rect.x + legend.padding,
        y: rect.y + legend.padding + legend.headerHeight / 2 + legend.fontSize * 0.35,
        "font-size": legend.fontSize,
        "font-weight": 700,
        "font-family": fontFamily,
        fill: labelInk,
      })}>${escapeText(legend.title)}</text>`;
    add("legend", "legend-swatch", rect, legend.title, frame);
    legend.entries.forEach((entry, index) => {
      const ink = paint(
        entry.emphasis === "emphasis"
          ? "var(--st-component-diagramScene-linkEmphasisStroke, #001f33)"
          : "var(--st-component-diagramScene-linkStroke, #0f172a)",
        tokens,
      ) ?? INK_FALLBACK;
      const dash = connectorDashArray(entry.strokeStyle);
      const row: OfficeRect = { x: rect.x, y: rect.y + entry.rowY, width: rect.width, height: entry.rowHeight };
      const middle = row.y + entry.rowHeight / 2;
      // An unfilled outline first: it gives the row a box both products can
      // select, and it is what the reader measures on the way back.
      const body =
        `<rect${attrs({ x: row.x, y: row.y, width: row.width, height: row.height, fill: "none", stroke: "none" })}/>` +
        `<line${attrs({
          x1: rect.x + legend.padding,
          y1: middle,
          x2: rect.x + legend.padding + legend.swatchWidth,
          y2: middle,
          stroke: ink,
          "stroke-width": 3.5,
          "stroke-linecap": "round",
          ...(dash === undefined ? {} : { "stroke-dasharray": dash }),
        })}/>` +
        `<text${attrs({
          x: rect.x + legend.padding + legend.swatchWidth + legend.swatchGap,
          y: middle + legend.fontSize * 0.35,
          "font-size": legend.fontSize,
          "font-family": fontFamily,
          fill: labelInk,
        })}>${escapeText(entry.label)}</text>`;
      add(`legend.row.${index}`, "legend-text", row, entry.label, body);
    });
  }

  const bounds = scene.bounds ?? { x: 0, y: 0, width: 1, height: 1 };
  const pad = 16;
  const ratio = options.page === undefined || options.page === "fit" ? undefined : PAGE_RATIOS[options.page];
  const viewX = bounds.x - pad;
  const viewY = bounds.y - pad;
  let viewWidth = bounds.width + pad * 2;
  let viewHeight = bounds.height + pad * 2;
  if (ratio !== undefined) {
    viewHeight = Math.max(viewHeight, viewWidth / ratio);
    viewWidth = Math.max(viewWidth, viewHeight * ratio);
  }
  const width = Math.round(options.width ?? viewWidth);
  const height = Math.round((width * viewHeight) / viewWidth);
  const revision = options.revision ?? 1;
  const manifest: OfficeManifest = {
    schema: OFFICE_SVG_SCHEMA,
    profile: OFFICE_SVG_PROFILE,
    documentDigest: options.documentDigest ?? "",
    revision,
    elements,
  };
  const svg =
    '<?xml version="1.0" encoding="UTF-8" standalone="no"?>\n' +
    `<svg${attrs({
      xmlns: "http://www.w3.org/2000/svg",
      version: "1.1",
      width: `${width}px`,
      height: `${height}px`,
      viewBox: `${num(viewX)} ${num(viewY)} ${num(viewWidth)} ${num(viewHeight)}`,
      "data-engram-schema": OFFICE_SVG_SCHEMA,
      "data-engram-profile": OFFICE_SVG_PROFILE,
      "data-engram-digest": manifest.documentDigest === "" ? undefined : manifest.documentDigest,
      "font-family": fontFamily,
    })}>` +
    `<title>${escapeText(title)}</title>` +
    `<desc>${escapeText(`${title} (engram revision ${String(revision)})`)}</desc>` +
    `<metadata id="sentropic-engram">${escapeText(JSON.stringify(manifest))}</metadata>` +
    `<rect${attrs({ x: viewX, y: viewY, width: viewWidth, height: viewHeight, fill: PAGE_FILL })}/>` +
    `<g${attrs({ id: "sentropic-diagram" })}>${groups.join("")}</g>` +
    "</svg>\n";
  return { svg, manifest, baseline: { digest: manifest.documentDigest, revision, elements } };
}
