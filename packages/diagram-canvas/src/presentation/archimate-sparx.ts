/**
 * Sparx-faithful ArchiMate notation for archimate@2 scenes (owner-validated r2.1, 11/12).
 *
 * Paint only: the layout engine keeps placing and routing; it reads the sizing
 * constants of `../layout/archimateGeometry.ts` (one 16:9 card, one 72 gap, one
 * zone padding). This module draws what the notation says:
 * - the silhouette of every element type inside the card box;
 * - the type label (kicker) and the corner icon in a 44 header row, band types
 *   carrying both in their band;
 * - constant font and icon sizes, so every ratio to the card is the same;
 * - the layer colours;
 * - one line style and one head pair per relation type, one head per shared fan.
 */
import { ARCHIMATE2_PROFILE_ID, type Entity, type Relation, type SemanticDocument } from "@sentropic/diagram-core";
import { ARCHIMATE_CARD, ARCHIMATE_HEADER_ROW, ARCHIMATE_ZONE_PADDING } from "../layout/archimateGeometry.js";
import { ARCHIMATE_MARK_VIEWBOX, archimateSparxIconPath } from "./archimate-symbols.js";
import { archimateLayerPaint, archimateToken, archimateVisualOf, type ArchimateVisual } from "./archimate.js";
import type { CardLineMeasure } from "./diagramCardModel.js";
import { escapeErdXml as esc } from "./erd.js";

/** World-unit anatomy of one card. */
export const ARCHIMATE_SPARX_GEOMETRY = Object.freeze({
  inset: 10, icon: 24, stroke: 2, round: 20, pill: 32, chamfer: 16, band: ARCHIMATE_HEADER_ROW, dogear: 22, bevel: 16,
  wave: 12, waveK: 34, tab: 54,
  kicker: { size: 12, lineHeight: 15 }, title: { size: 20, lineHeight: 25 }, desc: { size: 15, lineHeight: 19 },
  tabKicker: 12, tabTitle: 21,
});
const g = ARCHIMATE_SPARX_GEOMETRY;
const BASE_SIZE = { kicker: 22, title: 32, body: 24 } as const; // units of the shared line measurer
const WHOLE = Number.MAX_SAFE_INTEGER;
const r1 = (n: number) => Math.round(n * 10) / 10;
const FONT = "var(--st-component-diagramArchimate-fontFamily, var(--st-font-sans, system-ui, sans-serif))";

export interface ArchimateSparxText {
  readonly title: string;
  readonly kicker?: string;
  readonly body?: string;
  readonly subtitle?: string;
}

export interface ArchimateSparxNodeInput {
  readonly document: SemanticDocument;
  readonly entity: string;
  readonly text: ArchimateSparxText;
  readonly width: number;
  readonly height: number;
  readonly zone?: boolean;
  readonly collapsed?: boolean;
  readonly measure: CardLineMeasure;
}

/** The archimate@2 entity a scene node draws, or undefined for any other profile. */
export function archimateEntityOf(document: SemanticDocument, id: string): Entity | undefined {
  const entity = document.entities[id as keyof typeof document.entities];
  return entity !== undefined && entity.profile === ARCHIMATE2_PROFILE_ID ? entity : undefined;
}

type Face = readonly [number, number, number, number];
interface Silhouette { readonly d: string; readonly face: Face; readonly ir: number }

function silhouette(visual: ArchimateVisual, type: string, w: number, h: number, fill: string, border: string): Silhouette {
  const st = `fill="${fill}" stroke="${border}" stroke-width="${g.stroke}" stroke-linejoin="round"`;
  const ln = `fill="none" stroke="${border}" stroke-width="${g.stroke}" stroke-linejoin="round"`;
  const full: Face = [0, 0, w, h];
  const icon = visual.icon;
  switch (visual.shape) {
    case "rect-rounded": {
      const r = Math.min(icon === "service" || icon === "event" ? g.pill : g.round, h / 2);
      return { d: `<rect width="${w}" height="${h}" rx="${r}" ${st}/>`, face: full, ir: r > 24 ? 4 : 0 };
    }
    case "rect-chamfered": {
      const c = g.chamfer;
      return { d: `<path d="M${c} 0H${w - c}L${w} ${c}V${h - c}L${w - c} ${h}H${c}L0 ${h - c}V${c}Z" ${st}/>`, face: full, ir: 0 };
    }
    case "rect-top-band":
      return { d: `<rect width="${w}" height="${h}" ${st}/><path d="M0 ${g.band}H${w}" ${ln}/>`, face: [0, g.band, w, h], ir: 0 };
    case "rect-double-band":
      return { d: `<rect width="${w}" height="${h}" ${st}/><path d="M0 ${g.band}H${w}M0 ${h - 24}H${w}" ${ln}/>`, face: [0, g.band, w, h - 24], ir: 0 };
    case "rect-split-band":
      return { d: `<rect width="${w}" height="${h}" ${st}/><path d="M0 ${g.band}H${w / 2}V0" ${ln}/>`, face: [0, g.band, w, h], ir: 0 };
    case "rect-wave": {
      const a = g.wave, k = g.waveK;
      const band = type === "representation" ? g.band : 0;
      return {
        d: `<path d="M0 0H${w}V${h - a}C${w * 0.75} ${h - a + k} ${w * 0.25} ${h - a - k} 0 ${h - a}Z" ${st}/>` + (band ? `<path d="M0 ${band}H${w}" ${ln}/>` : ""),
        face: [0, band, w, h - 2 * a], ir: 0,
      };
    }
    case "rect-dogear": {
      const d = g.dogear;
      return { d: `<path d="M0 0H${w - d}L${w} ${d}V${h}H0Z" ${st}/><path d="M${w - d} 0V${d}H${w}" ${ln}/>`, face: full, ir: d };
    }
    case "box-3d": {
      const b = g.bevel;
      return {
        d: `<path d="M0 ${b}L${b} 0H${w}V${h - b}L${w - b} ${h}H0Z" ${st}/><path d="M0 ${b}H${w - b}L${w} 0M${w - b} ${b}V${h}" ${ln}/>`,
        face: [0, b, w - b, h], ir: 0,
      };
    }
    default: // rect-square, and the shapes a card never takes
      return { d: `<rect width="${w}" height="${h}" ${st}${icon === "gap" ? ' stroke-dasharray="6 4"' : ""}/>`, face: full, ir: 0 };
  }
}

const hasHeaderBand = (visual: ArchimateVisual, type: string) =>
  visual.shape === "rect-top-band" || visual.shape === "rect-double-band" || visual.shape === "rect-split-band" ||
  (visual.shape === "rect-wave" && type === "representation");

const kickerOf = (entity: Entity, text: ArchimateSparxText) => text.kicker ?? entity.type.replace(/-/g, " ");

function wrapped(measure: CardLineMeasure, text: string, role: "kicker" | "title" | "body", size: number, width: number): string[] {
  const lines = measure(text, role, (width * BASE_SIZE[role]) / size, WHOLE).lines;
  return lines.length === 0 ? [text] : [...lines];
}

/** One archimate@2 element, translate-ready: silhouette, icon, type label, name and optional description. */
export function renderArchimateSparxCard(input: ArchimateSparxNodeInput): string {
  const entity = archimateEntityOf(input.document, input.entity);
  const visual = entity === undefined ? undefined : archimateVisualOf(input.document, entity);
  if (entity === undefined || visual === undefined) return "";
  if (visual.grouping || input.zone === true) return renderGroupingZone(input, entity, visual);
  if (visual.operator !== undefined) {
    const ink = archimateToken("junctionBorder", "#0f172a");
    const circle = visual.operator === "or"
      ? `<circle cx="10" cy="10" r="9" fill="${archimateToken("junctionFill", "#ffffff")}" stroke="${ink}" stroke-width="2.5"/>`
      : `<circle cx="10" cy="10" r="10" fill="${ink}"/>`;
    return `<g class="st-diagramArchimateCard" data-archimate-type="junction" data-archimate-shape="circle-junction" data-archimate-operator="${visual.operator}">${circle}</g>`;
  }
  const { width: w, height: h, text, measure } = input;
  const paint = archimateLayerPaint(visual.layer);
  const sil = silhouette(visual, entity.type, w, h, paint.fill, paint.border);
  const [x0, y0, x1, y1] = sil.face;
  const hdr = hasHeaderBand(visual, entity.type);
  const iy = hdr ? g.inset : y0 + g.inset;
  const ix = x1 - g.inset - g.icon - sil.ir;
  const cx = (x0 + x1) / 2;
  const kicker = kickerOf(entity, text).toUpperCase();
  const title = wrapped(measure, text.title, "title", g.title.size, x1 - x0 - 2 * g.inset);
  const desc = text.body === undefined || text.body.trim() === "" ? [] : wrapped(measure, text.body, "body", g.desc.size, x1 - x0 - 2 * g.inset);
  const kickY = iy + (g.icon - g.kicker.lineHeight) / 2;
  const restTotal = title.length * g.title.lineHeight + (desc.length > 0 ? 4 + desc.length * g.desc.lineHeight : 0);
  const kickBottom = kickY + g.kicker.lineHeight + 3;
  const availB = y1 - 4;
  const below = (kickBottom + availB) / 2 - restTotal / 2;
  let y = hdr ? (y0 + y1) / 2 - restTotal / 2 : below >= kickBottom ? below : availB - restTotal;
  const base = (top: number, lh: number, size: number) => r1(top + lh / 2 + size * 0.35);
  let svg = sil.d;
  const glyph = archimateSparxIconPath(visual.icon ?? "");
  const iconPath = glyph === undefined ? undefined : entity.type === "representation" ? glyph + "M1.5 5.5h13" : glyph;
  if (iconPath !== undefined) {
    svg += `<g class="st-diagramArchimate-icon" data-archimate-icon="${esc(visual.icon ?? "")}" data-archimate-icon-x="${r1(ix)}" data-archimate-icon-y="${r1(iy)}" transform="translate(${r1(ix)} ${r1(iy)}) scale(${g.icon / 16})" aria-hidden="true"><path d="${iconPath}" fill="none" stroke="${paint.icon}" stroke-width="1.25" stroke-linecap="round" stroke-linejoin="round"/></g>`;
  }
  let body = `<text data-archimate-role="kicker" x="${r1(cx)}" y="${base(kickY, g.kicker.lineHeight, g.kicker.size)}" font-size="${g.kicker.size}" letter-spacing="0.5" fill="${paint.icon}">${esc(kicker)}</text>`;
  for (const line of title) {
    body += `<text data-archimate-role="title" x="${r1(cx)}" y="${base(y, g.title.lineHeight, g.title.size)}" font-size="${g.title.size}" font-weight="650" fill="${paint.ink}">${esc(line)}</text>`;
    y += g.title.lineHeight;
  }
  if (desc.length > 0) y += 4;
  for (const line of desc) {
    body += `<text data-archimate-role="body" x="${r1(cx)}" y="${base(y, g.desc.lineHeight, g.desc.size)}" font-size="${g.desc.size}" fill="${paint.ink}" fill-opacity="0.85">${esc(line)}</text>`;
    y += g.desc.lineHeight;
  }
  return `<g class="st-diagramArchimateCard" data-archimate-type="${esc(entity.type)}" data-archimate-shape="${visual.shape}" data-archimate-layer="${visual.layer}" data-archimate-card="${w}x${h}" data-archimate-header="${g.band}">${svg}<g text-anchor="middle" font-family="${FONT}">${body}</g></g>`;
}

/**
 * A frame with its tab, as zone (expanded) or as a card-sized box (folded). A grouping is dashed;
 * any other element that nests its parts (an actor around actors) keeps a solid frame in its layer colours.
 */
function renderGroupingZone(input: ArchimateSparxNodeInput, entity: Entity, visual: ArchimateVisual): string {
  const { width: w, height: h, text, measure } = input;
  const paint = archimateLayerPaint(visual.layer);
  const nested = !visual.grouping;
  const tabFill = nested ? paint.fill : archimateToken("groupingTabFill", "#e2e8f0");
  const widthOf = (value: string, role: "kicker" | "title", size: number, weight: number) => {
    const m = measure(value, role, WHOLE, 1);
    const units = Math.max(0, ...(m.lineWidths ?? []));
    return Math.ceil(((units * size) / BASE_SIZE[role]) * (weight > 500 ? 1.07 : 1));
  };
  const kicker = kickerOf(entity, text).toUpperCase();
  const tabWidth = Math.min(w, Math.max(widthOf(kicker, "kicker", g.tabKicker, 400), widthOf(text.title, "title", g.tabTitle, 700)) + 26);
  const sub = text.subtitle ?? text.body;
  const frame = `<rect width="${w}" height="${h}" fill="${archimateToken("groupingFill", "#f8fafc")}" stroke="${paint.border}" stroke-width="1.5"${nested ? "" : ' stroke-dasharray="7 5"'}/>` +
    `<rect width="${tabWidth}" height="${g.tab}" fill="${tabFill}" stroke="${paint.border}" stroke-width="1.5"/>`;
  const label = `<text data-archimate-role="kicker" x="12" y="20" font-size="${g.tabKicker}" letter-spacing="0.5" fill="${paint.icon}">${esc(kicker)}</text>` +
    `<text data-archimate-role="title" x="12" y="43" font-size="${g.tabTitle}" font-weight="700" fill="${paint.ink}">${esc(text.title)}</text>`;
  const note = input.collapsed === true && sub !== undefined && sub.trim() !== ""
    ? `<text data-archimate-role="body" x="12" y="${g.tab + 28}" font-size="${g.desc.size}" fill="${paint.ink}" fill-opacity="0.85">${esc(sub)}</text>` : "";
  return `<g class="st-diagramArchimateCard st-diagramArchimateZone" data-archimate-type="${esc(entity.type)}" data-archimate-shape="${visual.shape}" data-archimate-layer="${visual.layer}" data-archimate-nested="${nested}" data-archimate-zone="${input.collapsed === true ? "collapsed" : "expanded"}" data-archimate-zone-padding="${ARCHIMATE_ZONE_PADDING.top} ${ARCHIMATE_ZONE_PADDING.right} ${ARCHIMATE_ZONE_PADDING.bottom} ${ARCHIMATE_ZONE_PADDING.left}">${frame}<g font-family="${FONT}">${label}${note}</g></g>`;
}

export { ARCHIMATE_CARD, ARCHIMATE_MARK_VIEWBOX };

// ---- relations -------------------------------------------------------------------------

export type ArchimateHeadKind = "arrow" | "triangle" | "open" | "open-sm" | "dot" | "diamond-filled" | "diamond-hollow";

/** What one relation type draws: dash, source head, target head. */
export interface ArchimateRelationStyle {
  readonly dash?: string;
  readonly source?: ArchimateHeadKind;
  readonly target?: ArchimateHeadKind;
}

export const ARCHIMATE_RELATION_STYLES: Readonly<Record<string, ArchimateRelationStyle>> = Object.freeze({
  composition: { source: "diamond-filled" },
  aggregation: { source: "diamond-hollow" },
  assignment: { source: "dot", target: "arrow" },
  realization: { dash: "7 5", target: "triangle" },
  serving: { target: "open" },
  access: { dash: "2 4" },
  influence: { dash: "7 5", target: "open" },
  triggering: { target: "arrow" },
  flow: { dash: "7 5", target: "arrow" },
  association: {},
  specialization: { target: "triangle" },
});

export interface ArchimateRelationSpec {
  readonly type: string;
  readonly style: ArchimateRelationStyle;
}

const textOf = (item: Pick<Relation, "attributes">, key: string) => {
  const attribute = item.attributes[key];
  return attribute?.kind === "text" ? attribute.value : attribute?.kind === "enum" ? attribute.value : attribute?.kind === "boolean" ? String(attribute.value) : undefined;
};

/** The line style of an archimate@2 relation, or undefined for containment and other profiles. */
export function archimateRelationOf(relation: Relation | undefined): ArchimateRelationSpec | undefined {
  if (relation === undefined || relation.profile !== ARCHIMATE2_PROFILE_ID) return undefined;
  const base = ARCHIMATE_RELATION_STYLES[relation.type];
  if (base === undefined) return undefined;
  if (relation.type === "access") {
    const mode = textOf(relation, "accessMode");
    return { type: relation.type, style: { ...base, ...(mode === "read" || mode === "read-write" ? { source: "open-sm" as const } : {}), ...(mode === "write" || mode === "read-write" ? { target: "open-sm" as const } : {}) } };
  }
  if (relation.type === "association" && textOf(relation, "directed") === "true") return { type: relation.type, style: { target: "open" } };
  return { type: relation.type, style: base };
}

type Pt = readonly [number, number];
const HEAD_CUT: Readonly<Record<string, number>> = { arrow: 10, triangle: 12, dot: 8, "diamond-filled": 17, "diamond-hollow": 17 };
const INK_FALLBACK = "var(--st-component-diagramScene-linkStroke, var(--st-semantic-text-primary, #0f172a))";
const SURFACE = "var(--st-component-diagramScene-labelSurface, #ffffff)";

function head(kind: ArchimateHeadKind, tip: Pt, d: Pt, ink: string): string {
  const nx = -d[1], ny = d[0];
  const pt = (l: number, s: number) => `${r1(tip[0] - d[0] * l + nx * s)},${r1(tip[1] - d[1] * l + ny * s)}`;
  const open = (l: number, s: number) => `<polyline points="${pt(l, s)} ${pt(0, 0)} ${pt(l, -s)}" fill="none" stroke="${ink}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>`;
  switch (kind) {
    case "arrow": return `<polygon points="${pt(0, 0)} ${pt(12, 5.5)} ${pt(12, -5.5)}" fill="${ink}"/>`;
    case "triangle": return `<polygon points="${pt(0, 0)} ${pt(13, 7)} ${pt(13, -7)}" fill="${SURFACE}" stroke="${ink}" stroke-width="2" stroke-linejoin="round"/>`;
    case "open": return open(11, 6);
    case "open-sm": return open(8, 4.5);
    case "dot": return `<circle cx="${r1(tip[0] - d[0] * 4.5)}" cy="${r1(tip[1] - d[1] * 4.5)}" r="4.5" fill="${ink}"/>`;
    default: return `<polygon points="${pt(0, 0)} ${pt(9, 5.5)} ${pt(18, 0)} ${pt(9, -5.5)}" fill="${kind === "diamond-filled" ? ink : SURFACE}" stroke="${ink}" stroke-width="2" stroke-linejoin="round"/>`;
  }
}

/** Orthogonal polyline with rounded elbows. */
export function archimatePolyPath(pts: readonly Pt[], radius = 9): string {
  const first = pts[0]!;
  let d = `M${r1(first[0])} ${r1(first[1])}`;
  for (let i = 1; i < pts.length - 1; i += 1) {
    const a = pts[i - 1]!, b = pts[i]!, c = pts[i + 1]!;
    const l1 = Math.hypot(b[0] - a[0], b[1] - a[1]), l2 = Math.hypot(c[0] - b[0], c[1] - b[1]);
    const r = Math.min(radius, l1 / 2, l2 / 2);
    if (r < 1) { d += `L${r1(b[0])} ${r1(b[1])}`; continue; }
    d += `L${r1(b[0] - ((b[0] - a[0]) / l1) * r)} ${r1(b[1] - ((b[1] - a[1]) / l1) * r)}Q${r1(b[0])} ${r1(b[1])} ${r1(b[0] + ((c[0] - b[0]) / l2) * r)} ${r1(b[1] + ((c[1] - b[1]) / l2) * r)}`;
  }
  const z = pts[pts.length - 1]!;
  return d + `L${r1(z[0])} ${r1(z[1])}`;
}

export interface ArchimateEdgePaint {
  readonly occurrence: string;
  readonly points: readonly { readonly x: number; readonly y: number }[];
  readonly spec: ArchimateRelationSpec;
  /** Fan members paint their shared head once: the carrier draws it, the others do not. */
  readonly drawSourceHead?: boolean;
  readonly drawTargetHead?: boolean;
  readonly radius?: number;
  readonly ink?: string;
  readonly worldStroke?: boolean;
}

const unit = (a: Pt, b: Pt): Pt => {
  const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  return [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
};

/** One relation: shaft with its dash, then its source and target heads at the route ends. */
export function renderArchimateEdgeSvg(edge: ArchimateEdgePaint): string {
  const ink = edge.ink ?? INK_FALLBACK;
  const { style } = edge.spec;
  const p: Pt[] = edge.points.map((q) => [q.x, q.y] as const);
  if (p.length < 2) return "";
  const n = p.length;
  const d0 = unit(p[0]!, p[1]!), d1 = unit(p[n - 2]!, p[n - 1]!);
  const sourceKind = edge.drawSourceHead === false ? undefined : style.source;
  const targetKind = edge.drawTargetHead === false ? undefined : style.target;
  const A = p[0]!, Z = p[n - 1]!;
  const cut = (kind: ArchimateHeadKind | undefined, segment: number) => Math.min(kind === undefined ? 0 : HEAD_CUT[kind] ?? 0, segment / 2);
  const segStart = Math.hypot(p[1]![0] - A[0], p[1]![1] - A[1]);
  const segEnd = Math.hypot(Z[0] - p[n - 2]![0], Z[1] - p[n - 2]![1]);
  const cs = cut(style.source !== undefined && edge.drawSourceHead !== false ? style.source : undefined, segStart);
  const ct = cut(style.target !== undefined && edge.drawTargetHead !== false ? style.target : undefined, segEnd);
  const path: Pt[] = p.map((q) => [q[0], q[1]] as const);
  path[0] = [A[0] + d0[0] * cs, A[1] + d0[1] * cs];
  path[n - 1] = [Z[0] - d1[0] * ct, Z[1] - d1[1] * ct];
  const dash = style.dash === undefined ? "" : ` stroke-dasharray="${style.dash}"${edge.spec.type === "access" ? ' stroke-linecap="round"' : ""}`;
  const shaft = `<path data-scene-edge="${esc(edge.occurrence)}" data-connector-mode="r7" data-archimate-relation="${esc(edge.spec.type)}" d="${archimatePolyPath(path, edge.radius ?? 9)}" fill="none" stroke="${ink}" stroke-width="2"${edge.worldStroke === false ? ' vector-effect="non-scaling-stroke"' : ""} stroke-linejoin="round"${dash}/>`;
  const heads = (sourceKind === undefined ? "" : wrapHead(sourceKind, "source", edge.spec.type, head(sourceKind, A, [-d0[0], -d0[1]], ink))) +
    (targetKind === undefined ? "" : wrapHead(targetKind, "target", edge.spec.type, head(targetKind, Z, d1, ink)));
  return shaft + heads;
}

const wrapHead = (kind: ArchimateHeadKind, end: "source" | "target", type: string, svg: string) =>
  `<g data-archimate-head="${kind}" data-archimate-head-end="${end}" data-archimate-head-relation="${esc(type)}">${svg}</g>`;
