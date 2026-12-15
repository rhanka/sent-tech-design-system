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
import { ARCHIMATE_CARD, ARCHIMATE_HEADER_ROW, ARCHIMATE_ZONE_PADDING, ARCHIMATE_ZONE_TAB } from "../layout/archimateGeometry.js";
import { ARCHIMATE_MARK_VIEWBOX, archimateSparxIconPath } from "./archimate-symbols.js";
import { archimateLayerPaint, archimateToken, archimateVisualOf, type ArchimateVisual } from "./archimate.js";
import type { CardLineMeasure } from "./diagramCardModel.js";
import { escapeErdXml as esc } from "./erd.js";
import {
  wrapSvgNodeWithLink,
  type DiagramEntityLink,
  type DiagramLinkPolicy,
  type ExternalMarkPlacement,
} from "./svgLinks.js";

/**
 * World-unit anatomy of one card. The label tab reads its sizes and its padding from
 * `ARCHIMATE_ZONE_TAB`, which the layout engine reads too: the tab a route goes round, the barrier
 * the spacing audit checks and the box painted here are the same numbers and the same geometry
 * (`archimateZoneTab`).
 */
export const ARCHIMATE_SPARX_GEOMETRY = Object.freeze({
  inset: 10, icon: 24, stroke: 2, round: 20, pill: 32, chamfer: 16, band: ARCHIMATE_HEADER_ROW, dogear: 22, bevel: 16,
  wave: 12, waveK: 34, tab: ARCHIMATE_ZONE_TAB.tab, tabTwoLines: ARCHIMATE_ZONE_TAB.twoLines,
  kicker: { size: 12, lineHeight: 15 }, title: { size: 20, lineHeight: 25 }, desc: { size: 15, lineHeight: 19 },
  tabKicker: ARCHIMATE_ZONE_TAB.kickerSize, tabTitle: ARCHIMATE_ZONE_TAB.titleSize,
  tabTitleLineHeight: 19, tabPadding: ARCHIMATE_ZONE_TAB.padding, tabMaxTitleLines: 2, noteLineHeight: 19,
});
const g = ARCHIMATE_SPARX_GEOMETRY;
/** The anatomy with its sizes as plain numbers: raised type roles scale some of them. */
type Sizes<T> = { readonly [K in keyof T]: T[K] extends number ? number : Sizes<T[K]> };
type Geometry = Sizes<typeof g>;

/**
 * Type roles of a card, in world units. The validated card paints the type label at 12 and the name
 * at 20; a view fitted to a page at a small scale raises them (see `archimateLegibleType`) so both
 * stay readable on screen. The header row, the icon and the line heights follow the roles.
 */
export interface ArchimateSparxType {
  /** Font size of the element name. */
  readonly title: number;
  /** Font size of the type label. */
  readonly kicker: number;
  /** Lines the type label may take beside the icon: 1 when absent, 2 lets a long label wrap instead of widening every card. */
  readonly kickerLines?: 1 | 2;
}

/**
 * The card anatomy at the given type roles, for a type label of `lines` lines: the validated
 * anatomy itself when no roles are given. The header row holds the icon or the label, whichever
 * is taller, between two insets.
 */
function geometryOf(type: ArchimateSparxType | undefined, lines = 1): Geometry {
  if (type === undefined) return g;
  const k = type.kicker / g.kicker.size, t = type.title / g.title.size;
  const icon = r1(g.icon * k), lineHeight = r1(g.kicker.lineHeight * k);
  return {
    ...g, icon, band: r1(Math.max(icon, lines * lineHeight) + 2 * g.inset),
    kicker: { size: type.kicker, lineHeight },
    title: { size: type.title, lineHeight: r1(g.title.lineHeight * t) },
    desc: { size: r1(g.desc.size * t), lineHeight: r1(g.desc.lineHeight * t) },
  };
}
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
  /** Type roles of a card; the validated 12 / 20 when absent. A frame keeps its own tab sizes. */
  readonly type?: ArchimateSparxType;
  /** Optional navigation link: wraps the painted card, zone or junction in one native SVG `<a href>`. */
  readonly link?: DiagramEntityLink;
  /** Optional policy for external link attributes (for example `openExternalInNewTab`). */
  readonly linkPolicy?: DiagramLinkPolicy;
}

/** The archimate@2 entity a scene node draws, or undefined for any other profile. */
export function archimateEntityOf(document: SemanticDocument, id: string): Entity | undefined {
  const entity = document.entities[id as keyof typeof document.entities];
  return entity !== undefined && entity.profile === ARCHIMATE2_PROFILE_ID ? entity : undefined;
}

type Face = readonly [number, number, number, number];
interface Silhouette { readonly d: string; readonly face: Face; readonly ir: number }

function silhouette(geo: Geometry, visual: ArchimateVisual, type: string, w: number, h: number, fill: string, border: string): Silhouette {
  const st = `fill="${fill}" stroke="${border}" stroke-width="${geo.stroke}" stroke-linejoin="round"`;
  const ln = `fill="none" stroke="${border}" stroke-width="${geo.stroke}" stroke-linejoin="round"`;
  const rect = (extra = "") => `<rect width="${w}" height="${h}"${extra} ${st}/>`;
  const full: Face = [0, 0, w, h];
  const icon = visual.icon;
  switch (visual.shape) {
    case "rect-rounded": {
      const r = Math.min(icon === "service" || icon === "event" ? geo.pill : geo.round, h / 2);
      return { d: rect(` rx="${r}"`), face: full, ir: r > 24 ? 4 : 0 };
    }
    case "rect-chamfered": {
      const c = geo.chamfer;
      return { d: `<path d="M${c} 0H${w - c}L${w} ${c}V${h - c}L${w - c} ${h}H${c}L0 ${h - c}V${c}Z" ${st}/>`, face: full, ir: 0 };
    }
    case "rect-top-band":
      return { d: rect() + `<path d="M0 ${geo.band}H${w}" ${ln}/>`, face: [0, geo.band, w, h], ir: 0 };
    case "rect-double-band":
      return { d: rect() + `<path d="M0 ${geo.band}H${w}M0 ${h - 24}H${w}" ${ln}/>`, face: [0, geo.band, w, h - 24], ir: 0 };
    case "rect-split-band":
      return { d: rect() + `<path d="M0 ${geo.band}H${w / 2}V0" ${ln}/>`, face: [0, geo.band, w, h], ir: 0 };
    case "rect-wave": {
      const a = geo.wave, k = geo.waveK;
      const band = type === "representation" ? geo.band : 0;
      return {
        d: `<path d="M0 0H${w}V${h - a}C${w * 0.75} ${h - a + k} ${w * 0.25} ${h - a - k} 0 ${h - a}Z" ${st}/>` + (band ? `<path d="M0 ${band}H${w}" ${ln}/>` : ""),
        face: [0, band, w, h - 2 * a], ir: 0,
      };
    }
    case "rect-dogear": {
      const d = geo.dogear;
      return { d: `<path d="M0 0H${w - d}L${w} ${d}V${h}H0Z" ${st}/><path d="M${w - d} 0V${d}H${w}" ${ln}/>`, face: full, ir: d };
    }
    case "box-3d": {
      const b = geo.bevel;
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

interface FitResult {
  readonly lines: readonly string[];
  readonly wanted: number;
  readonly truncated: boolean;
  /**
   * Characters of the source text the painted lines do not show: the tail after the last shown
   * character plus the hidden remainder of every clipped line that a later line follows. A
   * whitespace run before a shown token is shown (as one space), so it is never counted here.
   */
  readonly hiddenLength: number;
}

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
 * line is itself shortened (with an ellipsis), since it has no word boundary to cut at. When even
 * one character plus the ellipsis is wider than the line, the shown line is empty: punctuation
 * that does not fit is never painted outside the box.
 */
function fitText(widthOf: (text: string) => number, text: string, maxWidth: number, maxLines: number): FitResult {
  // One token of a wrapped line, with where it sits in the source text. `space` marks the single
  // normalised space the painter shows for the whitespace run before it: the run is shown when
  // the token is, however long it is in the source.
  interface Tok { readonly start: number; readonly end: number; readonly space: boolean }
  interface SourcedLine { readonly text: string; readonly start: number; readonly end: number; readonly tokens: readonly Tok[] }
  const all: SourcedLine[] = [];
  let line = "";
  let lineTokens: Tok[] = [];
  let lineStart = 0;
  let lineEnd = 0;
  let hasLine = false;
  let spaced = false;
  for (const match of text.matchAll(TOKENS)) {
    const token = match[0];
    if (/^\s+$/.test(token)) { spaced = true; continue; }
    const start = match.index, end = start + token.length;
    const space = spaced && line !== "";
    const candidate = line + (space ? " " : "") + token;
    spaced = false;
    if (hasLine && widthOf(candidate) > maxWidth) {
      all.push({ text: line, start: lineStart, end: lineEnd, tokens: lineTokens });
      line = token; lineStart = start; lineTokens = [{ start, end, space: false }];
    } else {
      if (!hasLine) lineStart = start;
      line = candidate;
      lineTokens.push({ start, end, space });
    }
    lineEnd = end;
    hasLine = true;
  }
  if (hasLine) all.push({ text: line, start: lineStart, end: lineEnd, tokens: lineTokens });
  if (all.length === 0) return { lines: [], wanted: 0, truncated: false, hiddenLength: 0 };
  /** Shorten `value` to fit: whole words first, then single characters, ending with an ellipsis. */
  const clip = (value: string): { readonly shown: string; readonly prefix: number } => {
    if (widthOf(value) <= maxWidth) return { shown: value, prefix: value.length };
    const words = value.split(" ");
    while (words.length > 1) {
      words.pop();
      const head = words.join(" ");
      if (widthOf(head + ELLIPSIS) <= maxWidth) return { shown: head + ELLIPSIS, prefix: head.length };
    }
    let chars = [...words[0]!];
    while (chars.length > 1 && widthOf(chars.join("") + ELLIPSIS) > maxWidth) chars = chars.slice(0, -1);
    const shortened = chars.join("") + ELLIPSIS;
    const prefix = chars.join("").length;
    return widthOf(shortened) <= maxWidth ? { shown: shortened, prefix } : { shown: "", prefix: 0 };
  };
  /** Source index just after the first `prefix` normalised characters of `tokens` (`empty` at prefix 0). */
  const mappedEnd = (tokens: readonly Tok[], prefix: number, empty: number): number => {
    if (prefix <= 0) return empty;
    let seen = 0;
    for (const token of tokens) {
      if (token.space) {
        if (prefix === seen + 1) return token.start;
        seen += 1;
      }
      if (prefix <= seen + (token.end - token.start)) return token.start + (prefix - seen);
      seen += token.end - token.start;
    }
    const last = tokens[tokens.length - 1];
    return last === undefined ? empty : last.end;
  };
  const cap = Math.max(0, Math.floor(maxLines));
  if (cap === 0) return { lines: [], wanted: all.length, truncated: true, hiddenLength: text.length };
  const shownCount = Math.min(cap, all.length);
  let truncated = false;
  // `frontier` is the source index up to which every character is already classified (shown or
  // counted hidden). A line painted empty shows nothing at all — not even the whitespace run
  // before its first token — so from the frontier to that line's end is entirely hidden, and the
  // frontier then settles at the line's end: no character is counted twice or left as shown.
  let hiddenLength = 0;
  let frontier = 0;
  const kept = all.slice(0, cap).map((entry, index) => {
    const last = index === cap - 1 && all.length > cap;
    const isLastShown = index === shownCount - 1;
    let shown: string;
    let shownEnd: number;
    let spanEnd: number;
    if (last) {
      const entries = all.slice(index);
      const joined = entries.flatMap((item, itemIndex) => item.tokens.map((token, tokenIndex) => (itemIndex > 0 && tokenIndex === 0 ? { ...token, space: true } : token)));
      const clipped = clip(entries.map((item) => item.text).join(" "));
      shown = clipped.shown;
      truncated = true;
      shownEnd = clipped.prefix > 0 ? mappedEnd(joined, clipped.prefix, entries[0]!.start) : frontier;
      spanEnd = entries.at(-1)!.end;
    } else if (widthOf(entry.text) <= maxWidth) {
      shown = entry.text;
      shownEnd = entry.end;
      spanEnd = entry.end;
    } else {
      const clipped = clip(entry.text);
      shown = clipped.shown;
      truncated = true;
      shownEnd = clipped.prefix > 0 ? mappedEnd(entry.tokens, clipped.prefix, entry.start) : frontier;
      spanEnd = entry.end;
      // A clipped line a later shown line follows hides its own remainder too: account for every
      // clipped line, not only the first. A line shown non-empty advances the frontier past its
      // remainder below; an empty one is settled at its end (whitespace before it included).
    }
    if (shown === "") {
      hiddenLength += Math.max(0, spanEnd - frontier);
      frontier = spanEnd;
      if (isLastShown) hiddenLength += Math.max(0, text.length - frontier);
    } else if (isLastShown) {
      hiddenLength += Math.max(0, text.length - shownEnd);
      frontier = shownEnd;
    } else {
      hiddenLength += Math.max(0, spanEnd - shownEnd);
      frontier = spanEnd;
    }
    return shown;
  });
  return { lines: kept, wanted: all.length, truncated, hiddenLength };
}

/** Width measurer including the painter's per-glyph letter-spacing, as painted. */
const withLetterSpacing = (widthOf: (text: string) => number, spacing = 0.5) =>
  (text: string): number => widthOf(text) + spacing * [...text].length;

interface CardTextLayout {
  readonly geo: Geometry;
  readonly box: CardBox;
  readonly kicker: readonly string[];
  readonly title: readonly string[];
  readonly desc: readonly string[];
  readonly top: number;
  readonly overflow: readonly ArchimateTextOverflow[];
}

/** Width measurer at one painted role and size, as every fit below uses it. */
const pxOf = (measure: CardLineMeasure) => (role: "kicker" | "title" | "body", size: number, bold: boolean) => (value: string) => pixelWidth(measure, value, role, size, bold);

/** Collects the truncated slots of one box as overflow diagnostics under one code. */
function overflowReporter(code: ArchimateTextOverflow["code"], entityId: string) {
  const overflow: ArchimateTextOverflow[] = [];
  const report = (slot: ArchimateTextSlot, full: string, fit: FitResult, lineHeight: number, allocated: number) => {
    if (fit.truncated) overflow.push({ code, slot, entityId, neededPx: Math.ceil(fit.wanted * lineHeight), allocatedPx: Math.floor(allocated), text: full, severity: "info", reason: "truncated", hiddenLength: fit.hiddenLength });
  };
  return { overflow, report };
}

interface CardBox { readonly sil: Silhouette; readonly hdr: boolean; readonly kickY: number; readonly kickBottom: number; readonly iy: number }

/** The header row of a card: the icon and the `lines` lines of the type label, both centred in it. */
function cardBox(geo: Geometry, visual: ArchimateVisual, type: string, w: number, h: number, lines = 1): CardBox {
  const sil = silhouette(geo, visual, type, w, h, "", "");
  const hdr = hasHeaderBand(visual, type);
  const top = hdr ? geo.inset : sil.face[1] + geo.inset;
  const content = geo.band - 2 * geo.inset, label = lines * geo.kicker.lineHeight;
  const kickY = top + (content - label) / 2;
  return { sil, hdr, kickY, kickBottom: kickY + label + 3, iy: top + (content - geo.icon) / 2 };
}

/**
 * The type label of a card wrapped beside its icon, and the anatomy its line count implies: one
 * line on the validated card, up to `type.kickerLines` when the roles allow it.
 */
function cardHeader(input: ArchimateSparxNodeInput, entity: Entity, visual: ArchimateVisual) {
  const one = geometryOf(input.type);
  const [x0, , x1] = silhouette(one, visual, entity.type, input.width, input.height, "", "").face;
  const kicker = kickerOf(entity, input.text).toUpperCase();
  const widthOf = withLetterSpacing(pxOf(input.measure)("kicker", one.kicker.size, false));
  const fit = fitText(widthOf, kicker, x1 - x0 - 3 * one.inset - one.icon, input.type?.kickerLines ?? 1);
  const lines = Math.max(1, fit.lines.length);
  return { geo: lines > 1 ? geometryOf(input.type, lines) : one, kicker, fit, lines };
}

/** Lay out the text of a card inside its face: width and height are both bounds, never an estimate. */
function layoutCardText(input: ArchimateSparxNodeInput, entity: Entity, visual: ArchimateVisual): CardTextLayout {
  const { width: w, height: h, text, measure } = input;
  const { geo, kicker, fit: kickerFit, lines } = cardHeader(input, entity, visual);
  const box = cardBox(geo, visual, entity.type, w, h, lines);
  const { sil, hdr, kickBottom } = box;
  const [x0, y0, x1, y1] = sil.face;
  const width = x1 - x0 - 2 * geo.inset;
  const px = pxOf(measure);
  const hasBody = text.body !== undefined && text.body.trim() !== "";
  const heightOf = hdr ? y1 - y0 - 8 : y1 - 4 - kickBottom;
  const reserve = hasBody ? 4 + geo.desc.lineHeight : 0;
  const titleCap = Math.max(0, Math.floor((heightOf - reserve) / geo.title.lineHeight));
  const titleFit = fitText(px("title", geo.title.size, true), text.title, width, titleCap);
  const bodyCap = hasBody ? Math.max(0, Math.floor((heightOf - titleFit.lines.length * geo.title.lineHeight - 4) / geo.desc.lineHeight)) : 0;
  const bodyFit = hasBody ? fitText(px("body", geo.desc.size, false), text.body!, width, bodyCap) : { lines: [], wanted: 0, truncated: false, hiddenLength: 0 };
  const total = titleFit.lines.length * geo.title.lineHeight + (bodyFit.lines.length > 0 ? 4 + bodyFit.lines.length * geo.desc.lineHeight : 0);
  const availB = y1 - 4;
  const below = (kickBottom + availB) / 2 - total / 2;
  const top = hdr ? (y0 + y1) / 2 - total / 2 : below >= kickBottom ? below : availB - total;
  const { overflow, report } = overflowReporter("card-overflow", input.entity);
  report("kicker", kicker, kickerFit, geo.kicker.lineHeight, lines * geo.kicker.lineHeight);
  report("title", text.title, titleFit, geo.title.lineHeight, titleFit.lines.length * geo.title.lineHeight);
  if (hasBody) report("body", text.body!, bodyFit, geo.desc.lineHeight, bodyFit.lines.length * geo.desc.lineHeight);
  return { geo, box, kicker: kickerFit.lines.length === 0 ? [""] : kickerFit.lines, title: titleFit.lines.length === 0 && titleFit.wanted === 0 ? [""] : titleFit.lines, desc: bodyFit.lines, top, overflow };
}

/** Measured free corner and focus-ring geometry for one archimate@2 card, zone or junction. */
export interface ArchimateLinkDecoration {
  readonly externalMark: ExternalMarkPlacement;
  readonly focusRx?: number;
  readonly focusCircle?: { readonly cx: number; readonly cy: number; readonly r: number };
}

type Box4 = readonly [number, number, number, number];

function overlapArea(a: Box4, b: Box4): number {
  const w = Math.max(0, Math.min(a[2], b[2]) - Math.max(a[0], b[0]));
  const h = Math.max(0, Math.min(a[3], b[3]) - Math.max(a[1], b[1]));
  return w * h;
}

/**
 * Choose a measured free corner inside an archimate@2 silhouette for the decorative
 * external-link arrow so it never overlaps the ArchiMate corner icon, zone tab or text.
 */
export function archimateLinkDecoration(input: ArchimateSparxNodeInput): ArchimateLinkDecoration | undefined {
  const entity = archimateEntityOf(input.document, input.entity);
  const visual = entity === undefined ? undefined : archimateVisualOf(input.document, entity);
  if (entity === undefined || visual === undefined) return undefined;
  if (visual.operator !== undefined) {
    return {
      externalMark: { x: 13.5, y: 0.5, size: 6, stroke: archimateToken("junctionBorder", "#0f172a") },
      focusCircle: { cx: 10, cy: 10, r: 9 },
    };
  }
  const { width: w, height: h } = input;
  const paint = archimateLayerPaint(visual.layer);
  if (visual.grouping || input.zone === true) {
    const laid = layoutZoneText(input, entity);
    const size = Math.max(8, Math.min(12, Math.min(w, h) - 8));
    const inset = Math.min(g.inset, Math.max(2, Math.floor((Math.min(w, h) - size) / 2)));
    const topRightX = w - inset - size;
    const fitsBesideTab = laid.tabWidth + 6 <= topRightX;
    return {
      externalMark: {
        x: r1(topRightX),
        y: r1(fitsBesideTab ? inset : h - inset - size),
        size: r1(size),
        stroke: paint.icon,
      },
      focusRx: 2,
    };
  }
  const laid = layoutCardText(input, entity, visual);
  const { geo, kicker, title, desc } = laid;
  const { sil, hdr, kickY, iy } = laid.box;
  const [x0, y0, x1, y1] = sil.face;
  const size = Math.max(8, Math.min(12, Math.min(x1 - x0, y1 - y0) - 8));
  const inset = Math.min(geo.inset, Math.max(2, Math.floor((Math.min(x1 - x0, y1 - y0) - size) / 2)));
  const ix = x1 - geo.inset - geo.icon - sil.ir;
  const cx = (x0 + x1) / 2;
  const px = pxOf(input.measure);
  const obstacles: Box4[] = [
    [ix - 2, iy - 2, ix + geo.icon + 2, iy + geo.icon + 2],
  ];
  const kickerWidthOf = withLetterSpacing(px("kicker", geo.kicker.size, false));
  kicker.forEach((line, index) => {
    if (line === "") return;
    const lw = kickerWidthOf(line);
    const top = kickY + index * geo.kicker.lineHeight;
    obstacles.push([cx - lw / 2 - 2, top, cx + lw / 2 + 2, top + geo.kicker.lineHeight]);
  });
  let y = laid.top;
  const titleWidthOf = px("title", geo.title.size, true);
  for (const line of title) {
    if (line !== "") {
      const lw = titleWidthOf(line);
      obstacles.push([cx - lw / 2 - 2, y, cx + lw / 2 + 2, y + geo.title.lineHeight]);
    }
    y += geo.title.lineHeight;
  }
  if (desc.length > 0) y += 4;
  const descWidthOf = px("body", geo.desc.size, false);
  for (const line of desc) {
    if (line !== "") {
      const lw = descWidthOf(line);
      obstacles.push([cx - lw / 2 - 2, y, cx + lw / 2 + 2, y + geo.desc.lineHeight]);
    }
    y += geo.desc.lineHeight;
  }
  const bottomY = visual.shape === "rect-double-band" ? h - 12 - size / 2 : y1 - inset - size;
  const topY = hdr ? Math.max(2, (geo.band - size) / 2) : y0 + inset;
  const candidates: readonly { readonly x: number; readonly y: number }[] = [
    { x: visual.shape === "rect-double-band" ? w - inset - size : x1 - inset - size, y: bottomY },
    { x: x0 + inset, y: topY },
    { x: x0 + inset, y: bottomY },
  ];
  let best = candidates[0]!;
  let bestOverlap = Number.POSITIVE_INFINITY;
  for (const candidate of candidates) {
    const box: Box4 = [candidate.x, candidate.y, candidate.x + size, candidate.y + size];
    const total = obstacles.reduce((sum, obstacle) => sum + overlapArea(box, obstacle), 0);
    if (total === 0) {
      best = candidate;
      bestOverlap = 0;
      break;
    }
    if (total < bestOverlap) {
      best = candidate;
      bestOverlap = total;
    }
  }
  const focusRx =
    visual.shape === "rect-rounded"
      ? Math.max(2, Math.min(visual.icon === "service" || visual.icon === "event" ? geo.pill : geo.round, h / 2) - 2)
      : 3;
  return {
    externalMark: { x: r1(best.x), y: r1(best.y), size: r1(size), stroke: paint.icon },
    focusRx,
  };
}

/** One archimate@2 element, translate-ready: silhouette, icon, type label, name and optional description. */
export function renderArchimateSparxCard(input: ArchimateSparxNodeInput): string {
  const entity = archimateEntityOf(input.document, input.entity);
  const visual = entity === undefined ? undefined : archimateVisualOf(input.document, entity);
  if (entity === undefined || visual === undefined) return "";
  let cardSvg: string;
  if (visual.grouping || input.zone === true) {
    cardSvg = renderGroupingZone(input, entity, visual);
  } else if (visual.operator !== undefined) {
    const ink = archimateToken("junctionBorder", "#0f172a");
    const circle = visual.operator === "or"
      ? `<circle cx="10" cy="10" r="9" fill="${archimateToken("junctionFill", "#ffffff")}" stroke="${ink}" stroke-width="2.5"/>`
      : `<circle cx="10" cy="10" r="10" fill="${ink}"/>`;
    cardSvg = `<g class="st-diagramArchimateCard" data-archimate-type="junction" data-archimate-shape="circle-junction" data-archimate-operator="${visual.operator}">${circle}</g>`;
  } else {
    const { width: w, height: h } = input;
    const paint = archimateLayerPaint(visual.layer);
    const laid = layoutCardText(input, entity, visual);
    const { geo, kicker, title, desc } = laid;
    const { iy, kickY } = laid.box;
    const sil = silhouette(geo, visual, entity.type, w, h, paint.fill, paint.border);
    const [x0, , x1] = sil.face;
    const ix = x1 - geo.inset - geo.icon - sil.ir;
    const cx = (x0 + x1) / 2;
    let y = laid.top;
    const base = (top: number, lh: number, size: number) => r1(top + lh / 2 + size * 0.35);
    let svg = sil.d;
    const glyph = archimateSparxIconPath(visual.icon ?? "");
    const iconPath = glyph === undefined ? undefined : entity.type === "representation" ? glyph + "M1.5 5.5h13" : glyph;
    if (iconPath !== undefined) {
      svg += `<g class="st-diagramArchimate-icon" data-archimate-icon="${esc(visual.icon ?? "")}" data-archimate-icon-x="${r1(ix)}" data-archimate-icon-y="${r1(iy)}" transform="translate(${r1(ix)} ${r1(iy)}) scale(${geo.icon / 16})" aria-hidden="true"><path d="${iconPath}" fill="none" stroke="${paint.icon}" stroke-width="1.25" stroke-linecap="round" stroke-linejoin="round"/></g>`;
    }
    let body = kicker.map((line, index) => `<text data-archimate-role="kicker" x="${r1(cx)}" y="${base(kickY + index * geo.kicker.lineHeight, geo.kicker.lineHeight, geo.kicker.size)}" font-size="${geo.kicker.size}" letter-spacing="0.5" fill="${paint.icon}">${esc(line)}</text>`).join("");
    for (const line of title) {
      body += `<text data-archimate-role="title" x="${r1(cx)}" y="${base(y, geo.title.lineHeight, geo.title.size)}" font-size="${geo.title.size}" font-weight="650" fill="${paint.ink}">${esc(line)}</text>`;
      y += geo.title.lineHeight;
    }
    if (desc.length > 0) y += 4;
    for (const line of desc) {
      body += `<text data-archimate-role="body" x="${r1(cx)}" y="${base(y, geo.desc.lineHeight, geo.desc.size)}" font-size="${geo.desc.size}" fill="${paint.ink}" fill-opacity="0.85">${esc(line)}</text>`;
      y += geo.desc.lineHeight;
    }
    cardSvg = `<g class="st-diagramArchimateCard" data-archimate-type="${esc(entity.type)}" data-archimate-shape="${visual.shape}" data-archimate-layer="${visual.layer}" data-archimate-card="${w}x${h}" data-archimate-header="${geo.band}"${truncationAttr(laid.overflow)}>${svg}<g text-anchor="middle" font-family="${FONT}">${body}</g></g>`;
  }
  if (input.link === undefined) return cardSvg;
  const decoration = archimateLinkDecoration(input);
  const width = visual.operator !== undefined ? 20 : input.width;
  const height = visual.operator !== undefined ? 20 : input.height;
  return wrapSvgNodeWithLink(cardSvg, {
    link: input.link,
    rect: { x: 0, y: 0, width, height },
    ...(decoration?.focusRx === undefined ? {} : { focusRx: decoration.focusRx }),
    ...(decoration?.focusCircle === undefined ? {} : { focusCircle: decoration.focusCircle }),
    ...(decoration?.externalMark === undefined ? {} : { externalMark: decoration.externalMark }),
    ...(input.linkPolicy === undefined ? {} : { policy: input.linkPolicy }),
    entityId: input.entity,
  });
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
  const px = pxOf(measure);
  const inner = Math.max(0, w - g.tabPadding);
  const kicker = kickerOf(entity, text).toUpperCase();
  const kickerWidthOf = withLetterSpacing(px("kicker", g.tabKicker, false));
  const kickerFit = fitText(kickerWidthOf, kicker, inner, 1);
  const titleFit = fitText(px("title", g.tabTitle, true), text.title, inner, g.tabMaxTitleLines);
  const titleWidth = Math.max(0, ...titleFit.lines.map(px("title", g.tabTitle, true)));
  const kickerWidth = Math.max(0, ...kickerFit.lines.map(kickerWidthOf));
  const tabWidth = Math.min(w, Math.ceil(Math.max(kickerWidth, titleWidth)) + g.tabPadding);
  const tabHeight = titleFit.lines.length > 1 ? g.tabTwoLines : g.tab;
  const sub = text.subtitle ?? text.body;
  const noteTop = tabHeight + 13;
  const noteCap = Math.max(0, Math.floor((h - 6 - noteTop) / g.noteLineHeight));
  const showNote = input.collapsed === true && sub !== undefined && sub.trim() !== "";
  const noteFit = showNote ? fitText(px("body", g.desc.size, false), sub, Math.max(0, w - 24), noteCap) : { lines: [], wanted: 0, truncated: false, hiddenLength: 0 };
  const { overflow, report } = overflowReporter("zone-overflow", input.entity);
  report("kicker", kicker, kickerFit, g.tabKicker, g.tabKicker);
  report("title", text.title, titleFit, g.tabTitleLineHeight, g.tabMaxTitleLines * g.tabTitleLineHeight);
  if (showNote) report("body", sub, noteFit, g.noteLineHeight, noteCap * g.noteLineHeight);
  return { kicker: kickerFit.lines[0] ?? "", title: titleFit.lines.length === 0 && titleFit.wanted === 0 ? [""] : titleFit.lines, note: noteFit.lines, tabWidth, tabHeight, overflow };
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
/** Length of each head along the line, measured from its tip. */
const HEAD_LENGTH: Readonly<Record<ArchimateHeadKind, number>> = {
  arrow: 12, triangle: 13, open: 11, "open-sm": 8, half: 11, dot: 9, "diamond-filled": 18, "diamond-hollow": 18,
};
/** Half width of each head at the far end of its silhouette (the radius of the dot). */
const HEAD_HALF_WIDTH: Readonly<Record<ArchimateHeadKind, number>> = {
  arrow: 5.5, triangle: 7, open: 6, "open-sm": 4.5, half: 6, dot: 4.5, "diamond-filled": 5.5, "diamond-hollow": 5.5,
};
/** Heads that enclose an area (`open`, `open-sm` and `half` are polylines, with no interior). */
const HEAD_CLOSED: ReadonlySet<ArchimateHeadKind> = new Set<ArchimateHeadKind>([
  "arrow", "triangle", "dot", "diamond-filled", "diamond-hollow",
]);
/**
 * The part of the head the shaft stops short of, measured from the tip: the whole length for a
 * closed head, so the shaft ends ON its outline and never inside it; nothing for an open one,
 * whose barbs the shaft reaches.
 */
const headCut = (kind: ArchimateHeadKind): number => (HEAD_CLOSED.has(kind) ? HEAD_LENGTH[kind] : 0);
/** A shaft keeps at least this length between two heads when the route can hold it. */
const SHAFT_MIN = 6;
/** Smallest recognisable head scale: on a short route the shaft reservation shrinks (to nothing) before the head does. */
const HEAD_MIN_SCALE = 0.5;
const INK_FALLBACK = "var(--st-component-diagramScene-linkStroke, var(--st-semantic-text-primary, #0f172a))";
const SURFACE = "var(--st-component-diagramScene-labelSurface, #ffffff)";

function head(kind: ArchimateHeadKind, tip: Pt, d: Pt, ink: string, k = 1): string {
  const nx = -d[1], ny = d[0];
  const pt = (l: number, w: number) => `${r1(tip[0] - d[0] * l * k + nx * w * k)},${r1(tip[1] - d[1] * l * k + ny * w * k)}`;
  const stroke = `stroke="${ink}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"`;
  const length = HEAD_LENGTH[kind], half = HEAD_HALF_WIDTH[kind];
  switch (kind) {
    case "arrow": return `<polygon points="${pt(0, 0)} ${pt(length, half)} ${pt(length, -half)}" fill="${ink}"/>`;
    case "triangle": return `<polygon points="${pt(0, 0)} ${pt(length, half)} ${pt(length, -half)}" fill="${SURFACE}" stroke="${ink}" stroke-width="2" stroke-linejoin="round"/>`;
    case "open": return `<polyline points="${pt(length, half)} ${pt(0, 0)} ${pt(length, -half)}" fill="none" ${stroke}/>`;
    case "open-sm": return `<polyline points="${pt(length, half)} ${pt(0, 0)} ${pt(length, -half)}" fill="none" ${stroke}/>`;
    // ArchiMate 3.2 directed association: one barb of the open arrowhead, always on the left of the direction of travel.
    case "half": return `<polyline points="${pt(length, half)} ${pt(0, 0)}" fill="none" ${stroke}/>`;
    case "dot": return `<circle cx="${r1(tip[0] - d[0] * half * k)}" cy="${r1(tip[1] - d[1] * half * k)}" r="${r1(half * k)}" fill="${ink}"/>`;
    default: return `<polygon points="${pt(0, 0)} ${pt(length / 2, half)} ${pt(length, 0)} ${pt(length / 2, -half)}" fill="${kind === "diamond-filled" ? ink : SURFACE}" stroke="${ink}" stroke-width="2" stroke-linejoin="round"/>`;
  }
}

/** A closed head silhouette in world units: a convex polygon, or the disc of the source dot. */
type HeadShape =
  | { readonly kind: "poly"; readonly points: readonly Pt[] }
  | { readonly kind: "disc"; readonly centre: Pt; readonly radius: number };

const SHAPE_EPS = 1e-6;

/**
 * The closed silhouette a head paints at `scale`, or undefined for an open head: the shaft stops on
 * it, and no other head may share its area. The silhouette is the SERIALISED one: the same
 * arithmetic as `head()` and the same `r1` rounding the document carries, so a comparison of two
 * shapes is a comparison of the two `<polygon>`/`<circle>` elements the SVG will hold. Exact
 * coordinates are not enough: a dot of scale 0.5714 at (0,0) and an arrow at (12,0) meet exactly at
 * x = 5.1428 and do not overlap, but the document paints the dot out to 2.6 + 2.6 = 5.2 and the
 * arrow from 5.1 — a silent 0.1 px overlap. Every collision decision (`apartAt`, `planEdge`,
 * `clearCornerRadius`) is therefore taken on these numbers.
 */
function headShape(kind: ArchimateHeadKind, tip: Pt, d: Pt, scale: number): HeadShape | undefined {
  const nx = -d[1], ny = d[0];
  const at = (l: number, w: number): Pt =>
    [r1(tip[0] - d[0] * l * scale + nx * w * scale), r1(tip[1] - d[1] * l * scale + ny * w * scale)];
  const length = HEAD_LENGTH[kind], half = HEAD_HALF_WIDTH[kind];
  switch (kind) {
    case "arrow":
    case "triangle":
      return { kind: "poly", points: [at(0, 0), at(length, half), at(length, -half)] };
    case "dot":
      return { kind: "disc", centre: at(half, 0), radius: r1(half * scale) };
    case "diamond-filled":
    case "diamond-hollow":
      return { kind: "poly", points: [at(0, 0), at(length / 2, half), at(length, 0), at(length / 2, -half)] };
    default:
      return undefined;
  }
}

const crossOf = (a: Pt, b: Pt, c: Pt) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);

/** True when `p` lies strictly inside the convex polygon `poly` (its outline is not inside it). */
function convexContains(poly: readonly Pt[], p: Pt): boolean {
  let sign = 0;
  for (let index = 0; index < poly.length; index += 1) {
    const c = crossOf(poly[index]!, poly[(index + 1) % poly.length]!, p);
    if (Math.abs(c) <= SHAPE_EPS) return false;
    const side = c > 0 ? 1 : -1;
    if (sign === 0) sign = side;
    else if (side !== sign) return false;
  }
  return sign !== 0;
}

/** Orientation of a convex polygon given in order, as the sign of its signed area. */
function polygonSide(poly: readonly Pt[]): number {
  let area = 0;
  for (let index = 0; index < poly.length; index += 1) {
    const a = poly[index]!, b = poly[(index + 1) % poly.length]!;
    area += a[0] * b[1] - b[0] * a[1];
  }
  return area >= 0 ? 1 : -1;
}

/** The `[t0, t1]` part of segment `a`→`b` that lies inside the convex polygon, or undefined. */
function polygonInterval(poly: readonly Pt[], a: Pt, b: Pt): { readonly t0: number; readonly t1: number } | undefined {
  const side = polygonSide(poly);
  const dx = b[0] - a[0], dy = b[1] - a[1];
  let t0 = 0, t1 = 1;
  for (let index = 0; index < poly.length; index += 1) {
    const p = poly[index]!, q = poly[(index + 1) % poly.length]!;
    const ex = q[0] - p[0], ey = q[1] - p[1];
    // Inside is where `side * cross(edge, x - p)` is positive: a half-plane bound on t.
    const from = side * (ex * (a[1] - p[1]) - ey * (a[0] - p[0]));
    const slope = side * (ex * dy - ey * dx);
    if (Math.abs(slope) <= SHAPE_EPS) {
      if (from <= -SHAPE_EPS) return undefined; // this edge's half-plane excludes the whole line
      continue;
    }
    const t = -from / slope;
    if (slope > 0) t0 = Math.max(t0, t);
    else t1 = Math.min(t1, t);
    if (t1 - t0 <= SHAPE_EPS) return undefined;
  }
  return t1 > t0 ? { t0, t1 } : undefined;
}

/** The part of segment `a`→`b` that lies inside the head silhouette, or undefined. */
function shapeInterval(shape: HeadShape, a: Pt, b: Pt): { readonly t0: number; readonly t1: number } | undefined {
  if (shape.kind === "poly") return polygonInterval(shape.points, a, b);
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const fx = a[0] - shape.centre[0], fy = a[1] - shape.centre[1];
  const qa = dx * dx + dy * dy, qb = 2 * (fx * dx + fy * dy), qc = fx * fx + fy * fy - shape.radius * shape.radius;
  if (qa <= SHAPE_EPS * SHAPE_EPS) return undefined;
  const discriminant = qb * qb - 4 * qa * qc;
  if (discriminant <= 0) return undefined;
  const root = Math.sqrt(discriminant);
  const t0 = Math.max(0, (-qb - root) / (2 * qa)), t1 = Math.min(1, (-qb + root) / (2 * qa));
  return t1 - t0 > SHAPE_EPS ? { t0, t1 } : undefined;
}

/** Distance from `p` to the segment `a`→`b`. */
function pointSegmentDistance(p: Pt, a: Pt, b: Pt): number {
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const length = dx * dx + dy * dy;
  if (length <= SHAPE_EPS * SHAPE_EPS) return Math.hypot(p[0] - a[0], p[1] - a[1]);
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / length));
  return Math.hypot(p[0] - (a[0] + dx * t), p[1] - (a[1] + dy * t));
}

/** True when `p` lies inside the silhouette, clear of its outline (a graze is not a crossing). */
function insideShape(shape: HeadShape, p: Pt): boolean {
  if (shape.kind === "poly") return convexContains(shape.points, p);
  return Math.hypot(p[0] - shape.centre[0], p[1] - shape.centre[1]) < shape.radius - SHAPE_EPS;
}

/** True when two closed silhouettes share an area (touching is not overlapping). */
function shapesOverlap(a: HeadShape, b: HeadShape): boolean {
  if (a.kind === "disc" && b.kind === "disc") {
    return Math.hypot(a.centre[0] - b.centre[0], a.centre[1] - b.centre[1]) < a.radius + b.radius - SHAPE_EPS;
  }
  if (a.kind === "disc" || b.kind === "disc") {
    const disc = a.kind === "disc" ? a : b as { readonly kind: "disc"; readonly centre: Pt; readonly radius: number };
    const poly = (a.kind === "disc" ? b : a) as { readonly kind: "poly"; readonly points: readonly Pt[] };
    if (convexContains(poly.points, disc.centre)) return true;
    for (let index = 0; index < poly.points.length; index += 1) {
      if (pointSegmentDistance(disc.centre, poly.points[index]!, poly.points[(index + 1) % poly.points.length]!) < disc.radius - SHAPE_EPS) return true;
    }
    return false;
  }
  // Separating axis theorem: a gap on any edge normal of either polygon means they are apart.
  for (const [poly, other] of [[a.points, b.points], [b.points, a.points]] as const) {
    for (let index = 0; index < poly.length; index += 1) {
      const p = poly[index]!, q = poly[(index + 1) % poly.length]!;
      const nx = -(q[1] - p[1]), ny = q[0] - p[0];
      const length = Math.hypot(nx, ny) || 1;
      const ax = nx / length, ay = ny / length;
      const project = (points: readonly Pt[]) => points.reduce((box, point) => {
        const v = point[0] * ax + point[1] * ay;
        return [Math.min(box[0], v), Math.max(box[1], v)] as const;
      }, [Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY] as const);
      const left = project(poly), right = project(other);
      if (Math.min(left[1], right[1]) - Math.max(left[0], right[0]) <= SHAPE_EPS) return false;
    }
  }
  return true;
}

/**
 * Stops a shaft on the outside of a head it plugs into, walking in from the far end: the shaft keeps
 * the part of its route that stays out of the silhouette, cut where the route crosses the outline.
 * `baseElbow` can carry a short fan member past the canonical base and back, and two heads can end
 * up in the same corner; the shaft would then draw through the silhouette, which the hollow heads
 * show. Nothing of a shaft ever enters a head. A route that runs ALONG the outline (a fan member
 * whose base sits on its own bend, so its last segment is the head's base edge) or grazes a corner
 * does not enter the head: only a segment whose inside part has a real interior is cut.
 */
function clipShaft(path: readonly Pt[], shape: HeadShape | undefined, end: "start" | "end"): Pt[] {
  if (shape === undefined || path.length < 2) return [...path];
  const walk = end === "end" ? path : [...path].reverse();
  for (let index = 0; index + 1 < walk.length; index += 1) {
    const a = walk[index]!, b = walk[index + 1]!;
    const interval = shapeInterval(shape, a, b);
    if (interval === undefined) continue;
    const at = (t: number): Pt => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
    if (!insideShape(shape, at((interval.t0 + interval.t1) / 2))) continue;
    const kept: Pt[] = [...walk.slice(0, index + 1)];
    if (interval.t0 > SHAPE_EPS) kept.push(at(interval.t0));
    return end === "end" ? kept : kept.reverse();
  }
  return [...path];
}

/**
 * The area a rounded elbow sweeps: the elbow and the two points where the arc joins its segments.
 * A quadratic Bezier stays inside the triangle its three control points span, so this triangle
 * contains every point of the corner.
 */
function cornerTriangle(elbow: Pt, a: Pt, b: Pt, r: number): readonly Pt[] {
  const inA = unit(elbow, a), inB = unit(elbow, b);
  return [elbow, [elbow[0] + inA[0] * r, elbow[1] + inA[1] * r], [elbow[0] + inB[0] * r, elbow[1] + inB[1] * r]];
}

/**
 * Largest corner radius in `(0, hi]` whose rounded elbow stays clear of every head silhouette: an
 * arc that stays on the outline grazes, it does not enter. A smaller radius is always safer (its
 * triangle shrinks onto the elbow itself), so the answer is found by bisection.
 */
function clearCornerRadius(elbow: Pt, a: Pt, b: Pt, hi: number, heads: readonly HeadShape[]): number {
  if (hi <= 0 || heads.length === 0) return hi;
  const clear = (r: number): boolean => {
    const corner: HeadShape = { kind: "poly", points: cornerTriangle(elbow, a, b, r) };
    return heads.every((shape) => !shapesOverlap(corner, shape));
  };
  if (clear(hi)) return hi;
  let fits = 0, fails = hi;
  for (let step = 0; step < 20; step += 1) {
    const middle = (fits + fails) / 2;
    if (clear(middle)) fits = middle;
    else fails = middle;
  }
  return fits;
}

/**
 * Largest `k` in `(0, hi]` whose head silhouettes stay apart, by bisection on the scale (a smaller
 * head always fits), verifying the answer: a scale of 0 when even an invisible pair overlaps.
 */
function largestApartScale(hi: number, apart: (k: number) => boolean): number {
  if (hi <= 0) return 0;
  if (apart(hi)) return hi;
  let fits = 0, fails = hi;
  for (let step = 0; step < 24; step += 1) {
    const middle = (fits + fails) / 2;
    if (apart(middle)) fits = middle;
    else fails = middle;
  }
  return fits;
}

/**
 * Orthogonal polyline with rounded elbows. `heads` are the silhouettes the shaft plugs into: a
 * corner whose arc would sweep into one of them keeps the largest radius that stays outside it
 * (see `clearCornerRadius`), so rounding can never push a shaft into a head. The first and last
 * points are never rounded, so the attachment — the canonical base of a shared fan included — is
 * drawn at exactly the coordinates `planEdge` chose.
 */
export function archimatePolyPath(pts: readonly Pt[], radius = 9, heads: readonly HeadShape[] = []): string {
  const first = pts[0]!;
  let d = `M${r1(first[0])} ${r1(first[1])}`;
  for (let i = 1; i < pts.length - 1; i += 1) {
    const a = pts[i - 1]!, b = pts[i]!, c = pts[i + 1]!;
    const l1 = Math.hypot(b[0] - a[0], b[1] - a[1]), l2 = Math.hypot(c[0] - b[0], c[1] - b[1]);
    const r = clearCornerRadius(b, a, c, Math.min(radius, l1 / 2, l2 / 2), heads);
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

/** Append `point` unless it duplicates the current shaft end (elbow on the anchor, cut at the bend). */
function pushPt(path: Pt[], point: Pt): void {
  const last = path[path.length - 1];
  if (last === undefined || Math.hypot(point[0] - last[0], point[1] - last[1]) > 1e-9) path.push(point);
}

/** Length of a polyline. */
const polyLength = (points: readonly Pt[]): number =>
  points.slice(1).reduce((sum, point, index) => sum + Math.hypot(point[0] - points[index]![0], point[1] - points[index]![1]), 0);

/**
 * The elbow that redirects a route into a canonical base point `base` along the head direction
 * `dir`: from the anchor (the bend at the start of the terminal segment) one segment runs
 * perpendicular to `dir` to the elbow, then the last segment runs parallel to `dir` into the
 * base. When the base lies on the terminal segment's own line — the usual case, and the short
 * bent case where the base lies on that line extended past the bend — the elbow is the anchor
 * itself and the last segment simply extends or trims along that line to the base.
 */
function baseElbow(anchor: Pt, base: Pt, dir: Pt): Pt {
  const along = (base[0] - anchor[0]) * dir[0] + (base[1] - anchor[1]) * dir[1];
  return [base[0] - dir[0] * along, base[1] - dir[1] * along];
}

interface ParsedEdge {
  readonly raw: readonly Pt[];
  readonly d0: Pt;
  readonly d1: Pt;
  readonly total: number;
  /** Sum of the head lengths at scale 1 (both ends), the combined length the route must hold. */
  readonly need: number;
  /**
   * True when the total-length constraint alone would push the scale below `HEAD_MIN_SCALE`
   * (a short route, at or around `SHAFT_MIN`): the reservation shrank, not a head the route
   * geometrically admits. Such a member must not size a shared fan for its long members.
   */
  readonly shortRoute: boolean;
  /** Largest equal head scale this route admits, never 0 on a positive-length route: both heads together fit the total length (with `SHAFT_MIN` of shaft when the route can hold it, else the recognisable minimum, else the largest scale that fits with no reservation), and each head fits its terminal straight run. */
  readonly scale: number;
}

function parseEdge(edge: ArchimateEdgePaint): ParsedEdge | undefined {
  const raw: Pt[] = [];
  for (const q of edge.points) {
    const last = raw[raw.length - 1];
    if (last === undefined || Math.hypot(q.x - last[0], q.y - last[1]) > 1e-6) raw.push([q.x, q.y]);
  }
  if (raw.length < 2) return undefined;
  const n = raw.length;
  const { style } = edge.spec;
  const segment = (index: number) => Math.hypot(raw[index + 1]![0] - raw[index]![0], raw[index + 1]![1] - raw[index]![1]);
  const total = raw.slice(1).reduce((sum, _q, index) => sum + segment(index), 0);
  const runStart = segment(0), runEnd = segment(n - 2);
  const need = (style.source === undefined ? 0 : HEAD_LENGTH[style.source]) + (style.target === undefined ? 0 : HEAD_LENGTH[style.target]);
  let scale = 1;
  let shortRoute = false;
  if (need > 0) {
    // Both heads share one scale, so their combined length is `scale * need`: it is the
    // combined length, never each head alone, that must fit the route. The shaft reservation
    // (`SHAFT_MIN` between the head bases) shrinks on a short route before the scale drops
    // below the recognisable minimum; when even the minimum heads with no reservation are
    // longer than the route, the scale is `total / need` — both heads shrink equally and they
    // meet but never overlap. The terminal runs still cap the scale (a head never walks back
    // around its bend), so a route shorter than the minimum head keeps the largest head its
    // terminal run admits — positive, never zero. This is the one-dimensional bound only:
    // `planEdge` checks the silhouettes in two dimensions, and reports the painted scale.
    const totalScale = (total - SHAFT_MIN) / need;
    shortRoute = totalScale < HEAD_MIN_SCALE;
    scale = totalScale >= HEAD_MIN_SCALE ? Math.min(1, totalScale) : Math.min(HEAD_MIN_SCALE, total / need);
    if (style.source !== undefined) scale = Math.min(scale, runStart / HEAD_LENGTH[style.source]);
    if (style.target !== undefined) scale = Math.min(scale, runEnd / HEAD_LENGTH[style.target]);
  }
  return { raw, shortRoute, total, need, d0: unit(raw[0]!, raw[1]!), d1: unit(raw[n - 2]!, raw[n - 1]!), scale };
}

/** The canonical tip of a shared fan: rounded to the unit, so near-identical tips (0.3 apart) are one tip. */
const canonicalTip = (tip: Pt): Pt => [Math.round(tip[0]), Math.round(tip[1])];
/** The canonical direction of a shared fan: the rounded direction, renormalised — one exact vector per fan. */
const canonicalDir = (dir: Pt): Pt => {
  const x = r1(dir[0] * 100) / 100, y = r1(dir[1] * 100) / 100;
  const l = Math.hypot(x, y) || 1;
  return [x / l, y / l];
};

/** Identity of one painted head: type, end, kind, canonical tip and direction. Members of a shared fan share it. */
const fanKey = (type: string, item: HeadPlan) =>
  [type, item.end, item.kind, Math.round(item.tip[0]), Math.round(item.tip[1]), r1(item.dir[0] * 100), r1(item.dir[1] * 100)].join("|");

/** ONE canonical head geometry per shared fan: scale, tip and direction together. */
interface CanonicalHead {
  readonly scale: number;
  readonly tip: Pt;
  readonly dir: Pt;
  /** Relations sharing this head: more than one means its geometry is not this edge's to shrink. */
  readonly members: number;
  /**
   * True when a head this one collides with in two dimensions bound the scale, not this fan's own
   * routes: the head is painted smaller than its length allows, and the diagnostic says why.
   */
  readonly collided: boolean;
}

/** One relation joining two shared heads, as the 2D resolution needs it: both painted silhouettes. */
interface SharedPair {
  readonly occurrence: string;
  readonly sourceKey: string;
  readonly targetKey: string;
  readonly sourceKind: ArchimateHeadKind;
  readonly sourceTip: Pt;
  readonly sourceDir: Pt;
  readonly targetKind: ArchimateHeadKind;
  readonly targetTip: Pt;
  readonly targetDir: Pt;
}

const apartAt = (pair: SharedPair, sourceScale: number, targetScale: number): boolean => {
  const left = headShape(pair.sourceKind, pair.sourceTip, pair.sourceDir, sourceScale);
  const right = headShape(pair.targetKind, pair.targetTip, pair.targetDir, targetScale);
  return left === undefined || right === undefined || !shapesOverlap(left, right);
};

/**
 * ONE canonical head geometry per shared fan, computed from every member before any shaft is
 * trimmed: the canonical tip and direction (see above) and the smallest scale the fan's
 * ordinary members admit (see `parseEdge`). A short member (`shortRoute`: its total length
 * alone forced the reservation down) never sizes the shared head for its long members — the
 * head takes the scale the long members can carry, and the short member's shaft is extended
 * or redirected into that head's canonical base point (see `planEdge`). When every member
 * is short, the smallest scale among them (already subject to each terminal run) is used.
 * Every member then paints and trims against the same exact tip, direction and cut, whatever
 * the order of `edges` and whatever their occurrence ids are.
 *
 * A relation whose TWO ends are shared heads has no head of its own to shrink (`planEdge` must
 * leave every fan's canonical geometry alone, or the members would disagree), so the two
 * dimensions of that pair are resolved HERE, between the canonical groups, before anything is
 * painted: both groups take the largest common factor that separates the silhouettes an elbow
 * brought into the same corner. A smaller head is always safer, so the fixpoint only ever
 * shrinks, and the pairs are walked in occurrence order: the result depends on nothing but the
 * geometry, never on the order of `edges`. A group cut that way is flagged `collided`, and
 * `archimateEdgeDiagnostics` reports the loss at the scale actually painted. A configuration no
 * scale can separate does not exist (both silhouettes shrink onto their own tips), so every
 * collision is resolved; what can be impossible is keeping the heads recognisable, which is
 * exactly what the diagnostic names.
 */
function canonicalHeadGeometry(edges: readonly ArchimateEdgePaint[]): ReadonlyMap<string, CanonicalHead> {
  const groups = new Map<string, { normal: number; any: number; tip: Pt; dir: Pt; members: number }>();
  const pairs: SharedPair[] = [];
  for (const edge of edges) {
    const parsed = parseEdge(edge);
    if (parsed === undefined) continue;
    const { style } = edge.spec;
    const n = parsed.raw.length;
    const heads: HeadPlan[] = [];
    if (style.source !== undefined) heads.push({ kind: style.source, end: "source", tip: parsed.raw[0]!, dir: [-parsed.d0[0], -parsed.d0[1]], scale: parsed.scale });
    if (style.target !== undefined) heads.push({ kind: style.target, end: "target", tip: parsed.raw[n - 1]!, dir: parsed.d1, scale: parsed.scale });
    const keys: (string | undefined)[] = [];
    for (const item of heads) {
      const key = fanKey(edge.spec.type, item);
      keys.push(key);
      const group = groups.get(key) ?? { normal: Infinity, any: Infinity, tip: canonicalTip(item.tip), dir: canonicalDir(item.dir), members: 0 };
      group.members += 1;
      group.any = Math.min(group.any, parsed.scale);
      if (!parsed.shortRoute) group.normal = Math.min(group.normal, parsed.scale);
      groups.set(key, group);
    }
    const source = heads.find((item) => item.end === "source"), target = heads.find((item) => item.end === "target");
    if (source !== undefined && target !== undefined && keys[0] !== keys[1]) {
      const sourceGroup = groups.get(keys[0]!)!, targetGroup = groups.get(keys[1]!)!;
      pairs.push({
        occurrence: edge.occurrence, sourceKey: keys[0]!, targetKey: keys[1]!,
        sourceKind: source.kind, sourceTip: sourceGroup.tip, sourceDir: sourceGroup.dir,
        targetKind: target.kind, targetTip: targetGroup.tip, targetDir: targetGroup.dir,
      });
    }
  }
  const scales = new Map<string, number>();
  for (const [key, group] of groups) scales.set(key, group.normal === Infinity ? group.any : group.normal);
  const collided = new Set<string>();
  // Only a pair whose TWO ends are shared heads is resolved here. `planEdge` may not move a head the
  // drawing shares, but it does resize the head only this relation paints (`fitOther`) and it shrinks
  // its own silhouette in two dimensions when the fan's head leaves it no room: a head with one
  // member is not a fan, and dragging it into the joint fixpoint would shrink a whole fan for a
  // collision this relation can solve alone (P2-1).
  const shared = pairs.filter((pair) => (groups.get(pair.sourceKey)?.members ?? 0) > 1 && (groups.get(pair.targetKey)?.members ?? 0) > 1);
  const ordered = [...shared].sort((left, right) => (left.occurrence < right.occurrence ? -1 : left.occurrence > right.occurrence ? 1 : 0));
  for (let pass = 0; pass < 4; pass += 1) {
    let changed = false;
    for (const pair of ordered) {
      const sourceScale = scales.get(pair.sourceKey), targetScale = scales.get(pair.targetKey);
      if (sourceScale === undefined || targetScale === undefined) continue;
      if (apartAt(pair, sourceScale, targetScale)) continue;
      const same = largestApartScale(1, (k) => apartAt(pair, sourceScale * k, targetScale * k));
      scales.set(pair.sourceKey, sourceScale * same);
      scales.set(pair.targetKey, targetScale * same);
      collided.add(pair.sourceKey);
      collided.add(pair.targetKey);
      changed = true;
    }
    if (!changed) break;
  }
  const canonical = new Map<string, CanonicalHead>();
  for (const [key, group] of groups) {
    canonical.set(key, {
      scale: scales.get(key) ?? 0, tip: group.tip, dir: group.dir, members: group.members,
      collided: collided.has(key),
    });
  }
  return canonical;
}

/**
 * The geometry of one relation, from its route alone: duplicate consecutive points are merged (no
 * zero direction vector), each head is sized by its terminal straight run and by the combined
 * head length against the total route (see `parseEdge`), and the shaft stops where each head
 * begins — on the outline of a closed head, never inside it. Two heads are then checked in two
 * dimensions as well (`shapesOverlap`), because an elbow can bring them into the same corner.
 * When `canonical` is supplied, a shared head uses the fan's canonical geometry — scale, tip and
 * direction — for both its painted form and this shaft's end: every member shaft ends at the one
 * canonical base point (`tip - dir * cut`, identical coordinates for every member). A member
 * whose terminal run cannot reach that base — a short bent member whose canonical cut is longer
 * than its last straight run — has its last segment redirected at its bend into the base (see
 * `baseElbow`, so it is never disconnected), and the part of that route that would draw through
 * the shared silhouette is clipped at the outline (`clipShaft`). The other end keeps this edge's
 * own scale, shrunk when the canonical head at the shared end would otherwise leave it
 * overlapping that head.
 */
function planEdge(edge: ArchimateEdgePaint, canonical?: ReadonlyMap<string, CanonicalHead>): EdgePlan | undefined {
  const parsed = parseEdge(edge);
  if (parsed === undefined) return undefined;
  const { raw } = parsed;
  const n = raw.length;
  const { style } = edge.spec;
  const sourceItem: HeadPlan | undefined = style.source === undefined ? undefined : { kind: style.source, end: "source", tip: raw[0]!, dir: [-parsed.d0[0], -parsed.d0[1]], scale: parsed.scale };
  const targetItem: HeadPlan | undefined = style.target === undefined ? undefined : { kind: style.target, end: "target", tip: raw[n - 1]!, dir: parsed.d1, scale: parsed.scale };
  const canonOf = (item: HeadPlan | undefined): CanonicalHead | undefined =>
    item === undefined ? undefined : canonical?.get(fanKey(edge.spec.type, item));
  const sourceCanon = canonOf(sourceItem), targetCanon = canonOf(targetItem);
  let sourceScale = sourceCanon?.scale ?? sourceItem?.scale ?? parsed.scale;
  let targetScale = targetCanon?.scale ?? targetItem?.scale ?? parsed.scale;
  // A head only one relation paints is this relation's to resize; the canonical geometry of a fan
  // the drawing shares is not (every member would disagree). `fanKey` groups equal tips and
  // directions, so a fan of one member is the ordinary single relation.
  const sourceFixed = (sourceCanon?.members ?? 0) > 1, targetFixed = (targetCanon?.members ?? 0) > 1;
  // One canonical head (sized by the fan's ordinary members) plus this edge's own head at the
  // far end must still fit the route together: shrink only the own head — with `SHAFT_MIN`
  // between the bases when it fits, else with no reservation, never below zero — so the two
  // painted heads never overlap. Both ends canonical keep the fan geometry untouched here: that
  // pair is resolved between the canonical groups, before any shaft is trimmed (see
  // `canonicalHeadGeometry`), and `archimateEdgeDiagnostics` reports the painted scale.
  if (sourceItem !== undefined && targetItem !== undefined && sourceFixed !== targetFixed) {
    const fitOther = (canonLength: number, otherLength: number, otherScale: number): number => {
      const withShaft = (parsed.total - canonLength - SHAFT_MIN) / otherLength;
      const fitted = withShaft >= HEAD_MIN_SCALE ? withShaft : (parsed.total - canonLength) / otherLength;
      return Math.max(0, Math.min(otherScale, fitted));
    };
    if (sourceFixed) targetScale = fitOther(HEAD_LENGTH[sourceItem.kind] * sourceScale, HEAD_LENGTH[targetItem.kind], targetScale);
    else sourceScale = fitOther(HEAD_LENGTH[targetItem.kind] * targetScale, HEAD_LENGTH[sourceItem.kind], sourceScale);
  }
  // Length along the route bounds each head on its own line, but an elbow can bring the arrow
  // head and the dot/diamond of the source into the same corner, where length says nothing: two
  // heads must not share an area in TWO dimensions. Shrink what this relation may move — its own
  // heads, both equally when neither is shared — until the silhouettes are apart; a head a fan of
  // several members shares keeps its geometry and is reported instead (see the diagnostic).
  const sourceGeom = sourceItem === undefined ? undefined
    : { kind: sourceItem.kind, tip: sourceCanon?.tip ?? sourceItem.tip, dir: sourceCanon?.dir ?? sourceItem.dir };
  const targetGeom = targetItem === undefined ? undefined
    : { kind: targetItem.kind, tip: targetCanon?.tip ?? targetItem.tip, dir: targetCanon?.dir ?? targetItem.dir };
  if (sourceGeom !== undefined && targetGeom !== undefined) {
    const apart = (sourceAt: number, targetAt: number): boolean => {
      const left = headShape(sourceGeom.kind, sourceGeom.tip, sourceGeom.dir, sourceAt);
      const right = headShape(targetGeom.kind, targetGeom.tip, targetGeom.dir, targetAt);
      return left === undefined || right === undefined || !shapesOverlap(left, right);
    };
    if (!apart(sourceScale, targetScale)) {
      if (sourceFixed && targetFixed) {
        // Both ends are a fan head the drawing shares: its geometry is shared by every member, so
        // it is not shrunk here; `archimateEdgeDiagnostics` reports the painted scale.
      } else if (sourceFixed) {
        targetScale = largestApartScale(targetScale, (k) => apart(sourceScale, k));
      } else if (targetFixed) {
        sourceScale = largestApartScale(sourceScale, (k) => apart(k, targetScale));
      } else {
        const same = largestApartScale(1, (k) => apart(sourceScale * k, targetScale * k));
        sourceScale *= same;
        targetScale *= same;
      }
    }
  }
  // Shaft end at each side: the base point of the head PAINTED there, cut along the terminal
  // segment — the canonical tip and direction for a shared fan (the same exact coordinates for
  // every member), and always the scale resolved above. A head only this relation paints may have
  // been resized (`fitOther`, the 2D shrink), and its base moves with it: reading the fan's
  // canonical scale left the shaft stopping 4 px short of its own arrow (P1-r4). A closed head is
  // cut at its own outline, so the shaft ends on the silhouette and never inside it.
  const sourceBase: Pt = sourceItem === undefined ? raw[0]!
    : sourceCanon !== undefined
      ? [sourceCanon.tip[0] - sourceCanon.dir[0] * headCut(sourceItem.kind) * sourceScale, sourceCanon.tip[1] - sourceCanon.dir[1] * headCut(sourceItem.kind) * sourceScale]
      : [raw[0]![0] + parsed.d0[0] * headCut(sourceItem.kind) * sourceScale, raw[0]![1] + parsed.d0[1] * headCut(sourceItem.kind) * sourceScale];
  const targetBase: Pt = targetItem === undefined ? raw[n - 1]!
    : targetCanon !== undefined
      ? [targetCanon.tip[0] - targetCanon.dir[0] * headCut(targetItem.kind) * targetScale, targetCanon.tip[1] - targetCanon.dir[1] * headCut(targetItem.kind) * targetScale]
      : [raw[n - 1]![0] - parsed.d1[0] * headCut(targetItem.kind) * targetScale, raw[n - 1]![1] - parsed.d1[1] * headCut(targetItem.kind) * targetScale];
  const path: Pt[] = [];
  if (n === 2) {
    // One straight route: the shaft is the segment between the two end points above.
    pushPt(path, sourceBase);
    pushPt(path, targetBase);
  } else {
    pushPt(path, sourceBase);
    if (sourceCanon !== undefined) pushPt(path, baseElbow(raw[1]!, sourceBase, sourceCanon.dir));
    for (let i = 1; i < n - 1; i += 1) pushPt(path, raw[i]!);
    if (targetCanon !== undefined) pushPt(path, baseElbow(raw[n - 2]!, targetBase, targetCanon.dir));
    pushPt(path, targetBase);
  }
  const sourceShape = sourceGeom === undefined ? undefined : headShape(sourceGeom.kind, sourceGeom.tip, sourceGeom.dir, sourceScale);
  const targetShape = targetGeom === undefined ? undefined : headShape(targetGeom.kind, targetGeom.tip, targetGeom.dir, targetScale);
  // The shaft keeps the part of its route that stays outside both silhouettes (see `clipShaft`):
  // a single point means nothing of the shaft is visible between the heads.
  const shaft = clipShaft(clipShaft(path, sourceShape, "start"), targetShape, "end");
  const headPlan = (item: HeadPlan, canon: CanonicalHead | undefined, scale: number): HeadPlan =>
    canon === undefined ? { ...item, scale } : { ...item, tip: canon.tip, dir: canon.dir, scale };
  const heads: HeadPlan[] = [];
  if (sourceItem !== undefined) heads.push(headPlan(sourceItem, sourceCanon, sourceScale));
  if (targetItem !== undefined) heads.push(headPlan(targetItem, targetCanon, targetScale));
  // Two heads that meet — their bases on the same point of a route too short for both — leave no
  // shaft at all, so nothing is painted between them (only the heads, which touch).
  return { path: polyLength(shaft) < 1e-6 ? [] : shaft, heads };
}

/**
 * A relation whose two heads had to shrink below the recognisable minimum scale: the route is
 * shorter than both minimum heads together, or — `heads-collide-in-2d` — the geometry an elbow
 * makes, where two heads would share a corner and no scale long enough to be recognisable keeps
 * them apart. The heads are painted at the largest scale that fits (they meet, never overlap);
 * this diagnostic reports the loss instead of hiding it.
 */
export interface ArchimateEdgeDiagnostic {
  readonly code: "edge-heads-too-short";
  readonly occurrence: string;
  readonly relationType: string;
  readonly severity: "info";
  /**
   * What forced the scale: the route's own length (`below-minimum-head-scale`, the two minimum
   * heads do not fit the route), or a head this one collides with in two dimensions
   * (`heads-collide-in-2d`, the route is long enough but an elbow brings the silhouettes into the
   * same corner, so the scale is bounded by geometry, not by length).
   */
  readonly reason: "below-minimum-head-scale" | "heads-collide-in-2d";
  /** Length the two heads together need at the minimum recognisable scale. */
  readonly neededPx: number;
  /** Length of the route the heads had to fit. */
  readonly allocatedPx: number;
  /** The smallest head scale actually painted (below `HEAD_MIN_SCALE`). */
  readonly scale: number;
}

/**
 * The two-headed relations of `edges` whose painted heads could not both reach the recognisable
 * minimum scale (see `ArchimateEdgeDiagnostic`), planned with each shared fan's canonical
 * geometry: the scale the drawing actually paints is what is checked, so a pair of heads that had
 * to shrink in two dimensions is reported like one that had to shrink along the route. A
 * single-headed relation never reports here: its head already fits its terminal run at whatever
 * positive scale the run admits.
 */
export function archimateEdgeDiagnostics(edges: readonly ArchimateEdgePaint[]): readonly ArchimateEdgeDiagnostic[] {
  const canonical = canonicalHeadGeometry(edges);
  const diagnostics: ArchimateEdgeDiagnostic[] = [];
  for (const edge of edges) {
    const parsed = parseEdge(edge);
    const plan = planEdge(edge, canonical);
    if (parsed === undefined || plan === undefined || plan.heads.length < 2) continue;
    const combined = plan.heads.reduce((sum, item) => sum + HEAD_LENGTH[item.kind] * item.scale, 0);
    const smallest = Math.min(...plan.heads.map((item) => item.scale));
    if (combined > parsed.total + 1e-9 || smallest < HEAD_MIN_SCALE - 1e-9) {
      // A head shared with a group a collision cut is bounded by geometry, not by this route.
      const collided = plan.heads.some((item) => canonical.get(fanKey(edge.spec.type, item))?.collided === true);
      diagnostics.push({
        code: "edge-heads-too-short",
        occurrence: edge.occurrence,
        relationType: edge.spec.type,
        severity: "info",
        reason: collided ? "heads-collide-in-2d" : "below-minimum-head-scale",
        neededPx: HEAD_MIN_SCALE * parsed.need,
        allocatedPx: parsed.total,
        scale: smallest,
      });
    }
  }
  return diagnostics;
}

const DOTTED = new Set(["access", "realization"]);

function shaftSvg(edge: ArchimateEdgePaint, plan: EdgePlan): string {
  // Nothing of the shaft shows between the two heads (they meet on the route or the route turns
  // inside a shared head): the heads alone are painted.
  if (plan.path.length < 2) return "";
  const ink = edge.ink ?? INK_FALLBACK;
  const { line } = edge.spec.style;
  const dash = line === undefined ? "" : ` stroke-dasharray="${ARCHIMATE_LINE_PATTERNS[line]}"${DOTTED.has(edge.spec.type) || line === "dotted" ? ' stroke-linecap="round"' : ""}`;
  // The silhouettes this shaft plugs into, at the scale actually painted: no rounded elbow may
  // sweep into them (see `archimatePolyPath`).
  const heads = plan.heads.flatMap((item) => {
    const shape = headShape(item.kind, item.tip, item.dir, item.scale);
    return shape === undefined ? [] : [shape];
  });
  return `<path data-scene-edge="${esc(edge.occurrence)}" data-connector-mode="r7" data-archimate-relation="${esc(edge.spec.type)}" d="${archimatePolyPath(plan.path, edge.radius ?? 9, heads)}" fill="none" stroke="${ink}" stroke-width="2"${edge.worldStroke === false ? ' vector-effect="non-scaling-stroke"' : ""} stroke-linejoin="round"${dash}/>`;
}

/**
 * The shaft of one relation alone, trimmed at its own heads. A relation that shares a fan must be
 * painted through `renderArchimateShaftsByOccurrence` (or the batched scene fragments), which
 * computes the fan's canonical head geometry before trimming any member.
 */
export function renderArchimateShaftSvg(edge: ArchimateEdgePaint): string {
  const plan = planEdge(edge);
  return plan === undefined ? "" : shaftSvg(edge, plan);
}

/**
 * The shafts of a set of relations by occurrence, trimmed with the ONE canonical head geometry of
 * each shared fan (see `canonicalHeadGeometry`), computed before any shaft is trimmed. Degenerate
 * routes map to an empty string, like the single-edge painter.
 */
export function renderArchimateShaftsByOccurrence(edges: readonly ArchimateEdgePaint[]): ReadonlyMap<string, string> {
  const canonical = canonicalHeadGeometry(edges);
  const shafts = new Map<string, string>();
  for (const edge of edges) {
    const plan = planEdge(edge, canonical);
    shafts.set(edge.occurrence, plan === undefined ? "" : shaftSvg(edge, plan));
  }
  return shafts;
}

/** The shafts of a set of relations, in input order, each trimmed at its fan's canonical head geometry. */
export function renderArchimateShaftLayer(edges: readonly ArchimateEdgePaint[]): string {
  const shafts = renderArchimateShaftsByOccurrence(edges);
  return edges.map((edge) => shafts.get(edge.occurrence) ?? "").join("");
}

const wrapHead = (plan: HeadPlan, type: string, ink: string) =>
  `<g data-archimate-head="${plan.kind}" data-archimate-head-end="${plan.end}" data-archimate-head-relation="${esc(type)}">${head(plan.kind, plan.tip, plan.dir, ink, plan.scale)}</g>`;

/**
 * The heads of a set of relations, painted ONCE each and meant to sit above every shaft. Two relations
 * of the same type whose head has the same tip and direction (the members of a shared fan) own one
 * head, sized by the fan's canonical scale (`canonicalHeadGeometry`): every member's shaft, painted
 * through the batched shaft layer, stops at exactly this head. The ink owner is the member with the
 * lowest occurrence id, whatever the order of `edges`; the geometry never depends on that choice.
 */
export function renderArchimateHeadLayer(edges: readonly ArchimateEdgePaint[]): string {
  const canonical = canonicalHeadGeometry(edges);
  const owned = new Map<string, { readonly occurrence: string; readonly svg: string }>();
  for (const edge of edges) {
    const plan = planEdge(edge, canonical);
    if (plan === undefined) continue;
    const ink = edge.ink ?? INK_FALLBACK;
    for (const item of plan.heads) {
      const key = fanKey(edge.spec.type, item);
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
