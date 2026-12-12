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
  wave: 12, waveK: 34, tab: 54, tabTwoLines: 66,
  kicker: { size: 12, lineHeight: 15 }, title: { size: 20, lineHeight: 25 }, desc: { size: 15, lineHeight: 19 },
  tabKicker: 12, tabTitle: 21, tabTitleLineHeight: 19, tabPadding: 26, tabMaxTitleLines: 2, noteLineHeight: 19,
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

/** The slot a text-fit diagnostic names. */
export type ArchimateTextSlot = "kicker" | "title" | "body";

/** One slot whose text does not fit its box: the painter shows an ellipsis, this reports what was cut. */
export interface ArchimateTextOverflow {
  readonly code: "card-overflow" | "zone-overflow";
  readonly slot: ArchimateTextSlot;
  readonly entityId: string;
  /** Height the whole text needs, in world units. */
  readonly neededPx: number;
  /** Height the box allocates to the slot, in world units. */
  readonly allocatedPx: number;
  /** The unabridged slot text. */
  readonly text: string;
  readonly severity: "info";
  readonly reason: "truncated";
  /** Number of characters of `text` that the painted lines do not show. */
  readonly hiddenLength: number;
}

interface FitResult { readonly lines: readonly string[]; readonly wanted: number; readonly truncated: boolean }

const TOKENS = /\s+|[^\s·/_.-]+[·/_.-]?|[·/_.-]/gu;
const ELLIPSIS = "…";

/** Width in world units of one unwrapped string at the painted size. */
function pixelWidth(measure: CardLineMeasure, text: string, role: "kicker" | "title" | "body", size: number, bold: boolean): number {
  if (text === "") return 0;
  const measured = measure(text, role, WHOLE, WHOLE);
  const units = Math.max(0, ...(measured.lineWidths ?? [text.length * BASE_SIZE[role] * 0.55]));
  return (units * size / BASE_SIZE[role]) * (bold ? 1.07 : 1);
}

/**
 * Wrap `text` inside `maxWidth` and `maxLines`, deterministically. Lines break at spaces and at the
 * separators of an identifier. When the text needs more lines than allowed, the last allowed line
 * keeps whole words and ends with an ellipsis; only a single unbreakable token wider than the
 * line is itself shortened (with an ellipsis), since it has no word boundary to cut at.
 */
function fitText(widthOf: (text: string) => number, text: string, maxWidth: number, maxLines: number): FitResult {
  const tokens = text.replace(/\s*\n\s*/g, " ").match(TOKENS) ?? [];
  const all: string[] = [];
  let line = "";
  let spaced = false;
  for (const token of tokens) {
    if (/^\s+$/.test(token)) { spaced = true; continue; }
    const candidate = line + (spaced && line !== "" ? " " : "") + token;
    spaced = false;
    if (line !== "" && widthOf(candidate) > maxWidth) { all.push(line); line = token; } else line = candidate;
  }
  if (line !== "") all.push(line);
  if (all.length === 0) return { lines: [], wanted: 0, truncated: false };
  const clip = (value: string): string => {
    if (widthOf(value) <= maxWidth) return value;
    const words = value.split(" ");
    while (words.length > 1) {
      words.pop();
      const head = words.join(" ") + ELLIPSIS;
      if (widthOf(head) <= maxWidth) return head;
    }
    let chars = [...words[0]!];
    while (chars.length > 1 && widthOf(chars.join("") + ELLIPSIS) > maxWidth) chars = chars.slice(0, -1);
    return chars.join("") + ELLIPSIS;
  };
  const cap = Math.max(0, Math.floor(maxLines));
  if (cap === 0) return { lines: [], wanted: all.length, truncated: true };
  let truncated = false;
  const kept = all.slice(0, cap).map((value, index) => {
    const last = index === cap - 1 && all.length > cap;
    const source = last ? all.slice(index).join(" ") : value;
    const shown = last ? clip(source.endsWith(ELLIPSIS) ? source : source + ELLIPSIS) : widthOf(value) <= maxWidth ? value : clip(value);
    if (last || shown !== value) truncated = true;
    return shown;
  });
  return { lines: kept, wanted: all.length, truncated };
}

const hidden = (full: string, lines: readonly string[]) =>
  Math.max(0, full.replace(/\s+/g, "").length - lines.join("").replace(new RegExp(ELLIPSIS, "g"), "").replace(/\s+/g, "").length);

interface CardTextLayout {
  readonly kicker: string;
  readonly title: readonly string[];
  readonly desc: readonly string[];
  readonly top: number;
  readonly overflow: readonly ArchimateTextOverflow[];
}

interface CardBox { readonly sil: Silhouette; readonly hdr: boolean; readonly kickBottom: number; readonly iy: number }

function cardBox(visual: ArchimateVisual, type: string, w: number, h: number): CardBox {
  const sil = silhouette(visual, type, w, h, "", "");
  const hdr = hasHeaderBand(visual, type);
  const iy = hdr ? g.inset : sil.face[1] + g.inset;
  const kickY = iy + (g.icon - g.kicker.lineHeight) / 2;
  return { sil, hdr, kickBottom: kickY + g.kicker.lineHeight + 3, iy };
}

/** Lay out the text of a card inside its face: width and height are both bounds, never an estimate. */
function layoutCardText(input: ArchimateSparxNodeInput, entity: Entity, visual: ArchimateVisual): CardTextLayout {
  const { width: w, height: h, text, measure } = input;
  const { sil, hdr, kickBottom } = cardBox(visual, entity.type, w, h);
  const [x0, y0, x1, y1] = sil.face;
  const width = x1 - x0 - 2 * g.inset;
  const kicker = kickerOf(entity, text).toUpperCase();
  const px = (role: "kicker" | "title" | "body", size: number, bold: boolean) => (value: string) => pixelWidth(measure, value, role, size, bold);
  const kickerFit = fitText(px("kicker", g.kicker.size, false), kicker, width - g.icon - g.inset, 1);
  const hasBody = text.body !== undefined && text.body.trim() !== "";
  const heightOf = hdr ? y1 - y0 - 8 : y1 - 4 - kickBottom;
  const reserve = hasBody ? 4 + g.desc.lineHeight : 0;
  const titleCap = Math.max(1, Math.floor((heightOf - reserve) / g.title.lineHeight));
  const titleFit = fitText(px("title", g.title.size, true), text.title, width, titleCap);
  const bodyCap = hasBody ? Math.max(0, Math.floor((heightOf - titleFit.lines.length * g.title.lineHeight - 4) / g.desc.lineHeight)) : 0;
  const bodyFit = hasBody ? fitText(px("body", g.desc.size, false), text.body!, width, bodyCap) : { lines: [], wanted: 0, truncated: false };
  const total = titleFit.lines.length * g.title.lineHeight + (bodyFit.lines.length > 0 ? 4 + bodyFit.lines.length * g.desc.lineHeight : 0);
  const availB = y1 - 4;
  const below = (kickBottom + availB) / 2 - total / 2;
  const top = hdr ? (y0 + y1) / 2 - total / 2 : below >= kickBottom ? below : availB - total;
  const overflow: ArchimateTextOverflow[] = [];
  const report = (slot: ArchimateTextSlot, full: string, fit: FitResult, lineHeight: number, allocated: number) => {
    if (!fit.truncated) return;
    overflow.push({
      code: "card-overflow", slot, entityId: input.entity, neededPx: Math.ceil(fit.wanted * lineHeight), allocatedPx: Math.floor(allocated),
      text: full, severity: "info", reason: "truncated", hiddenLength: hidden(full, fit.lines),
    });
  };
  report("kicker", kicker, kickerFit, g.kicker.lineHeight, g.kicker.lineHeight);
  report("title", text.title, titleFit, g.title.lineHeight, titleFit.lines.length * g.title.lineHeight);
  if (hasBody) report("body", text.body!, bodyFit, g.desc.lineHeight, bodyFit.lines.length * g.desc.lineHeight);
  return { kicker: kickerFit.lines[0] ?? "", title: titleFit.lines.length === 0 ? [""] : titleFit.lines, desc: bodyFit.lines, top, overflow };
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
  const { width: w, height: h } = input;
  const paint = archimateLayerPaint(visual.layer);
  const sil = silhouette(visual, entity.type, w, h, paint.fill, paint.border);
  const [x0, , x1] = sil.face;
  const { iy } = cardBox(visual, entity.type, w, h);
  const ix = x1 - g.inset - g.icon - sil.ir;
  const cx = (x0 + x1) / 2;
  const laid = layoutCardText(input, entity, visual);
  const { kicker, title, desc } = laid;
  const kickY = iy + (g.icon - g.kicker.lineHeight) / 2;
  let y = laid.top;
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
  return `<g class="st-diagramArchimateCard" data-archimate-type="${esc(entity.type)}" data-archimate-shape="${visual.shape}" data-archimate-layer="${visual.layer}" data-archimate-card="${w}x${h}" data-archimate-header="${g.band}"${truncationAttr(laid.overflow)}>${svg}<g text-anchor="middle" font-family="${FONT}">${body}</g></g>`;
}

const truncationAttr = (overflow: readonly ArchimateTextOverflow[]) =>
  overflow.length === 0 ? "" : ` data-archimate-truncated="${[...new Set(overflow.map((item) => item.slot))].join(" ")}"`;

interface ZoneTextLayout {
  readonly kicker: string;
  readonly title: readonly string[];
  readonly note: readonly string[];
  readonly tabWidth: number;
  readonly tabHeight: number;
  readonly overflow: readonly ArchimateTextOverflow[];
}

/** The tab of a frame and the note of a folded one, both bounded by the frame's own width and height. */
function layoutZoneText(input: ArchimateSparxNodeInput, entity: Entity): ZoneTextLayout {
  const { width: w, height: h, text, measure } = input;
  const px = (role: "kicker" | "title" | "body", size: number, bold: boolean) => (value: string) => pixelWidth(measure, value, role, size, bold);
  const inner = Math.max(0, w - g.tabPadding);
  const kicker = kickerOf(entity, text).toUpperCase();
  const kickerFit = fitText(px("kicker", g.tabKicker, false), kicker, inner, 1);
  const titleFit = fitText(px("title", g.tabTitle, true), text.title, inner, g.tabMaxTitleLines);
  const titleWidth = Math.max(0, ...titleFit.lines.map(px("title", g.tabTitle, true)));
  const kickerWidth = Math.max(0, ...kickerFit.lines.map(px("kicker", g.tabKicker, false)));
  const tabWidth = Math.min(w, Math.ceil(Math.max(kickerWidth, titleWidth)) + g.tabPadding);
  const tabHeight = titleFit.lines.length > 1 ? g.tabTwoLines : g.tab;
  const sub = text.subtitle ?? text.body;
  const noteTop = tabHeight + 13;
  const noteCap = Math.max(0, Math.floor((h - 6 - noteTop) / g.noteLineHeight));
  const showNote = input.collapsed === true && sub !== undefined && sub.trim() !== "";
  const noteFit = showNote ? fitText(px("body", g.desc.size, false), sub, Math.max(0, w - 24), noteCap) : { lines: [], wanted: 0, truncated: false };
  const overflow: ArchimateTextOverflow[] = [];
  const report = (slot: ArchimateTextSlot, full: string, fit: FitResult, lineHeight: number, allocated: number) => {
    if (!fit.truncated) return;
    overflow.push({
      code: "zone-overflow", slot, entityId: input.entity, neededPx: Math.ceil(fit.wanted * lineHeight), allocatedPx: Math.floor(allocated),
      text: full, severity: "info", reason: "truncated", hiddenLength: hidden(full, fit.lines),
    });
  };
  report("kicker", kicker, kickerFit, g.tabKicker, g.tabKicker);
  report("title", text.title, titleFit, g.tabTitleLineHeight, g.tabMaxTitleLines * g.tabTitleLineHeight);
  if (showNote) report("body", sub, noteFit, g.noteLineHeight, noteCap * g.noteLineHeight);
  return { kicker: kickerFit.lines[0] ?? "", title: titleFit.lines.length === 0 ? [""] : titleFit.lines, note: noteFit.lines, tabWidth, tabHeight, overflow };
}

/**
 * A frame with its tab, as zone (expanded) or as a card-sized box (folded). A grouping is dashed;
 * any other element that nests its parts (an actor around actors) keeps a solid frame in its layer colours.
 */
function renderGroupingZone(input: ArchimateSparxNodeInput, entity: Entity, visual: ArchimateVisual): string {
  const { width: w, height: h } = input;
  const paint = archimateLayerPaint(visual.layer);
  const nested = !visual.grouping;
  const tabFill = nested ? paint.fill : archimateToken("groupingTabFill", "#e2e8f0");
  const laid = layoutZoneText(input, entity);
  const two = laid.title.length > 1;
  const frame = `<rect width="${w}" height="${h}" fill="${archimateToken("groupingFill", "#f8fafc")}" stroke="${paint.border}" stroke-width="1.5"${nested ? "" : ' stroke-dasharray="7 5"'}/>` +
    `<rect width="${laid.tabWidth}" height="${laid.tabHeight}" fill="${tabFill}" stroke="${paint.border}" stroke-width="1.5"/>`;
  const kickerY = two ? 17 : 20;
  const titleY = (index: number) => (two ? 38 : 43) + index * g.tabTitleLineHeight;
  const label = `<text data-archimate-role="kicker" x="12" y="${kickerY}" font-size="${g.tabKicker}" letter-spacing="0.5" fill="${paint.icon}">${esc(laid.kicker)}</text>` +
    laid.title.map((line, index) => `<text data-archimate-role="title" x="12" y="${titleY(index)}" font-size="${g.tabTitle}" font-weight="700" fill="${paint.ink}">${esc(line)}</text>`).join("");
  const note = laid.note.map((line, index) =>
    `<text data-archimate-role="body" x="12" y="${laid.tabHeight + 28 + index * g.noteLineHeight}" font-size="${g.desc.size}" fill="${paint.ink}" fill-opacity="0.85">${esc(line)}</text>`).join("");
  return `<g class="st-diagramArchimateCard st-diagramArchimateZone" data-archimate-type="${esc(entity.type)}" data-archimate-shape="${visual.shape}" data-archimate-layer="${visual.layer}" data-archimate-nested="${nested}" data-archimate-zone="${input.collapsed === true ? "collapsed" : "expanded"}" data-archimate-zone-padding="${ARCHIMATE_ZONE_PADDING.top} ${ARCHIMATE_ZONE_PADDING.right} ${ARCHIMATE_ZONE_PADDING.bottom} ${ARCHIMATE_ZONE_PADDING.left}" data-archimate-tab="${laid.tabWidth}x${laid.tabHeight}"${truncationAttr(laid.overflow)}>${frame}<g font-family="${FONT}">${label}${note}</g></g>`;
}

/** The painted tab of a frame (zone) in its own box coordinates: the area that folds it. */
export function archimateZoneTab(input: ArchimateSparxNodeInput): { readonly width: number; readonly height: number } | undefined {
  const entity = archimateEntityOf(input.document, input.entity);
  const visual = entity === undefined ? undefined : archimateVisualOf(input.document, entity);
  if (entity === undefined || visual === undefined || visual.operator !== undefined || !(visual.grouping || input.zone === true)) return undefined;
  const { tabWidth, tabHeight } = layoutZoneText(input, entity);
  return { width: tabWidth, height: tabHeight };
}

/**
 * Every slot of an archimate@2 node whose text does not fit its box (the painter ends it with an
 * ellipsis). An empty list means nothing was cut. Same arithmetic as the painter, so the report
 * names exactly what the drawing hides.
 */
export function archimateTextOverflow(input: ArchimateSparxNodeInput): readonly ArchimateTextOverflow[] {
  const entity = archimateEntityOf(input.document, input.entity);
  const visual = entity === undefined ? undefined : archimateVisualOf(input.document, entity);
  if (entity === undefined || visual === undefined || visual.operator !== undefined) return [];
  return visual.grouping || input.zone === true ? layoutZoneText(input, entity).overflow : layoutCardText(input, entity, visual).overflow;
}

export { ARCHIMATE_CARD, ARCHIMATE_MARK_VIEWBOX };

// ---- relations -------------------------------------------------------------------------

export type ArchimateHeadKind = "arrow" | "triangle" | "open" | "open-sm" | "half" | "dot" | "diamond-filled" | "diamond-hollow";

/** What one relation type draws: line pattern, source head, target head (ArchiMate 3.2 notation). */
export interface ArchimateRelationStyle {
  /** `dashed` (influence, flow), `dotted` (realization, access) or a solid line. */
  readonly line?: "dashed" | "dotted";
  readonly source?: ArchimateHeadKind;
  readonly target?: ArchimateHeadKind;
}

/** The stroke-dasharray of each line pattern: a dash is long, a dot is a round point. */
export const ARCHIMATE_LINE_PATTERNS: Readonly<Record<"dashed" | "dotted", string>> = Object.freeze({ dashed: "7 5", dotted: "0.1 5" });

export const ARCHIMATE_RELATION_STYLES: Readonly<Record<string, ArchimateRelationStyle>> = Object.freeze({
  composition: { source: "diamond-filled" },
  aggregation: { source: "diamond-hollow" },
  assignment: { source: "dot", target: "arrow" },
  realization: { line: "dotted", target: "triangle" },
  serving: { target: "open" },
  access: { line: "dotted" },
  influence: { line: "dashed", target: "open" },
  triggering: { target: "arrow" },
  flow: { line: "dashed", target: "arrow" },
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
  // A directed association ends in a half arrowhead (ArchiMate 3.2), not the open arrowhead of serving.
  if (relation.type === "association" && textOf(relation, "directed") === "true") return { type: relation.type, style: { target: "half" } };
  return { type: relation.type, style: base };
}

type Pt = readonly [number, number];
/** Length of each head along the line and the part of it that the shaft stops short of. */
const HEAD_LENGTH: Readonly<Record<ArchimateHeadKind, number>> = {
  arrow: 12, triangle: 13, open: 11, "open-sm": 8, half: 11, dot: 9, "diamond-filled": 18, "diamond-hollow": 18,
};
const HEAD_CUT: Readonly<Record<ArchimateHeadKind, number>> = {
  arrow: 10, triangle: 12, open: 0, "open-sm": 0, half: 0, dot: 8, "diamond-filled": 17, "diamond-hollow": 17,
};
/** A shaft keeps at least this length between two heads; a head never shrinks below MIN_HEAD_SCALE. */
const SHAFT_MIN = 6;
const MIN_HEAD_SCALE = 0.4;
const INK_FALLBACK = "var(--st-component-diagramScene-linkStroke, var(--st-semantic-text-primary, #0f172a))";
const SURFACE = "var(--st-component-diagramScene-labelSurface, #ffffff)";

function head(kind: ArchimateHeadKind, tip: Pt, d: Pt, ink: string, k = 1): string {
  const nx = -d[1], ny = d[0];
  const pt = (l: number, w: number) => `${r1(tip[0] - d[0] * l * k + nx * w * k)},${r1(tip[1] - d[1] * l * k + ny * w * k)}`;
  const stroke = `stroke="${ink}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"`;
  switch (kind) {
    case "arrow": return `<polygon points="${pt(0, 0)} ${pt(12, 5.5)} ${pt(12, -5.5)}" fill="${ink}"/>`;
    case "triangle": return `<polygon points="${pt(0, 0)} ${pt(13, 7)} ${pt(13, -7)}" fill="${SURFACE}" stroke="${ink}" stroke-width="2" stroke-linejoin="round"/>`;
    case "open": return `<polyline points="${pt(11, 6)} ${pt(0, 0)} ${pt(11, -6)}" fill="none" ${stroke}/>`;
    case "open-sm": return `<polyline points="${pt(8, 4.5)} ${pt(0, 0)} ${pt(8, -4.5)}" fill="none" ${stroke}/>`;
    // ArchiMate 3.2 directed association: one barb of the open arrowhead, always on the left of the direction of travel.
    case "half": return `<polyline points="${pt(11, 6)} ${pt(0, 0)}" fill="none" ${stroke}/>`;
    case "dot": return `<circle cx="${r1(tip[0] - d[0] * 4.5 * k)}" cy="${r1(tip[1] - d[1] * 4.5 * k)}" r="${r1(4.5 * k)}" fill="${ink}"/>`;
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
  readonly radius?: number;
  readonly ink?: string;
  readonly worldStroke?: boolean;
}

/** One end of a relation: the head it draws, where, which way and how large. */
interface HeadPlan { readonly kind: ArchimateHeadKind; readonly end: "source" | "target"; readonly tip: Pt; readonly dir: Pt; readonly scale: number }
interface EdgePlan { readonly path: readonly Pt[]; readonly heads: readonly HeadPlan[] }

const unit = (a: Pt, b: Pt): Pt => {
  const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  return [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
};

/** Drop `length` of the path from its end (walking back over short segments), keeping two points. */
function trimEnd(points: readonly Pt[], length: number): Pt[] {
  const out = points.map((q) => q);
  let rest = length;
  while (out.length > 2) {
    const last = out[out.length - 1]!, before = out[out.length - 2]!;
    const segment = Math.hypot(last[0] - before[0], last[1] - before[1]);
    if (segment > rest) break;
    rest -= segment;
    out.pop();
  }
  const last = out[out.length - 1]!, before = out[out.length - 2]!;
  const segment = Math.hypot(last[0] - before[0], last[1] - before[1]);
  const d = segment === 0 ? [0, 0] as const : unit(before, last);
  const cut = Math.min(rest, segment);
  out[out.length - 1] = [last[0] - d[0] * cut, last[1] - d[1] * cut];
  return out;
}

/**
 * The geometry of one relation, from its route alone: duplicate consecutive points are merged (no
 * zero direction vector), both ends keep the head's clearance (a head shrinks, never below 40 %,
 * when the route is shorter than the heads and a minimal shaft), and the shaft stops where each head
 * begins. The shaft is trimmed at every head the relation draws, whoever paints that head.
 */
function planEdge(edge: ArchimateEdgePaint): EdgePlan | undefined {
  const raw: Pt[] = [];
  for (const q of edge.points) {
    const last = raw[raw.length - 1];
    if (last === undefined || Math.hypot(q.x - last[0], q.y - last[1]) > 1e-6) raw.push([q.x, q.y]);
  }
  if (raw.length < 2) return undefined;
  const n = raw.length;
  const { style } = edge.spec;
  const total = raw.slice(1).reduce((sum, q, index) => sum + Math.hypot(q[0] - raw[index]![0], q[1] - raw[index]![1]), 0);
  const need = (style.source === undefined ? 0 : HEAD_LENGTH[style.source]) + (style.target === undefined ? 0 : HEAD_LENGTH[style.target]);
  const scale = need === 0 ? 1 : Math.max(MIN_HEAD_SCALE, Math.min(1, (total - SHAFT_MIN) / need));
  const cutOf = (kind: ArchimateHeadKind | undefined) => kind === undefined ? 0 : Math.min(HEAD_CUT[kind] * scale, total / 2);
  const d0 = unit(raw[0]!, raw[1]!), d1 = unit(raw[n - 2]!, raw[n - 1]!);
  let path = trimEnd(raw, cutOf(style.target));
  path = trimEnd([...path].reverse(), cutOf(style.source)).reverse();
  const heads: HeadPlan[] = [];
  if (style.source !== undefined) heads.push({ kind: style.source, end: "source", tip: raw[0]!, dir: [-d0[0], -d0[1]], scale });
  if (style.target !== undefined) heads.push({ kind: style.target, end: "target", tip: raw[n - 1]!, dir: d1, scale });
  return { path, heads };
}

const DOTTED = new Set(["access", "realization"]);

/** The shaft of one relation, trimmed at its heads, with its line pattern. */
export function renderArchimateShaftSvg(edge: ArchimateEdgePaint): string {
  const plan = planEdge(edge);
  if (plan === undefined) return "";
  const ink = edge.ink ?? INK_FALLBACK;
  const { line } = edge.spec.style;
  const dash = line === undefined ? "" : ` stroke-dasharray="${ARCHIMATE_LINE_PATTERNS[line]}"${DOTTED.has(edge.spec.type) || line === "dotted" ? ' stroke-linecap="round"' : ""}`;
  return `<path data-scene-edge="${esc(edge.occurrence)}" data-connector-mode="r7" data-archimate-relation="${esc(edge.spec.type)}" d="${archimatePolyPath(plan.path, edge.radius ?? 9)}" fill="none" stroke="${ink}" stroke-width="2"${edge.worldStroke === false ? ' vector-effect="non-scaling-stroke"' : ""} stroke-linejoin="round"${dash}/>`;
}

const wrapHead = (plan: HeadPlan, type: string, ink: string) =>
  `<g data-archimate-head="${plan.kind}" data-archimate-head-end="${plan.end}" data-archimate-head-relation="${esc(type)}">${head(plan.kind, plan.tip, plan.dir, ink, plan.scale)}</g>`;

/**
 * The heads of a set of relations, painted ONCE each and meant to sit above every shaft. Two relations
 * of the same type whose head has the same tip and direction (the members of a shared fan) own one
 * head; the owner is the member with the lowest occurrence id, whatever the order of `edges`.
 */
export function renderArchimateHeadLayer(edges: readonly ArchimateEdgePaint[]): string {
  const owned = new Map<string, { readonly occurrence: string; readonly svg: string }>();
  for (const edge of edges) {
    const plan = planEdge(edge);
    if (plan === undefined) continue;
    const ink = edge.ink ?? INK_FALLBACK;
    for (const item of plan.heads) {
      const key = [edge.spec.type, item.end, item.kind, r1(item.tip[0]), r1(item.tip[1]), r1(item.dir[0] * 100), r1(item.dir[1] * 100)].join("|");
      const current = owned.get(key);
      if (current === undefined || edge.occurrence < current.occurrence) owned.set(key, { occurrence: edge.occurrence, svg: wrapHead(item, edge.spec.type, ink) });
    }
  }
  return [...owned.entries()].sort(([left], [right]) => (left < right ? -1 : left > right ? 1 : 0)).map(([, value]) => value.svg).join("");
}

/** One relation alone: shaft then its heads (for a relation that shares nothing). */
export function renderArchimateEdgeSvg(edge: ArchimateEdgePaint): string {
  return renderArchimateShaftSvg(edge) + renderArchimateHeadLayer([edge]);
}
