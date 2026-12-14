import { DIAGRAM_SCENE_SPACING as spacing } from '../layout/spacing.generated.js';
import { narrowMinWidthForLines, narrowWidestWord, narrowWrapWords, type NarrowWidthOf } from "./narrowText.js";
import { getDiagramGlyph } from "./registry.js";
/**
 * DiagramCard shared model — geometry, projection and line layout (DC-1).
 *
 * Pure TypeScript, zero imports: the Svelte `DiagramCard` (barrel graph)
 * and the `diagram-render` pure renderer (subpath graph) both consume this
 * module, so it must live outside both subpath directories and import
 * nothing. Glyph path data arrives via props (resolved by the caller from
 * the `diagram-icons` subpath); this module never resolves a glyph name.
 *
 * One geometry source (§5.6): every number below is frozen by
 * spec/SPEC_EVOL_DS_DIAGRAM_CARDS.md §5.3/Appendix A and mirrors
 * - the `diagramCard` component tokens (`packages/tokens/src/component.ts`),
 * - `packages/diagram-canvas/src/layout/measure.ts`
 *   (`FIXED_CARD_WIDTH 460`, `FIXED_CARD_HEIGHT 200`,
 *   `TOGGLE_ALLOCATION 66`, `CONTENT_INSET 16`, `RULE_GAP 4`).
 * The token↔constant agreement test asserts the sources agree.
 *
 * Line boxes use the kit's 1/64 px grid (`floor(size * 1.3 * 64) / 64`,
 * cf. `frameHeaderContent`): with those boxes the frozen content sums
 * exactly — footer text-box bottom at `198 − 9.25`, rule gaps 4/4 — instead
 * of drifting by fractional pixels (DIF-04). Text baselines follow the
 * kit's glyph bounds: a 24 px role sits 22 px above its baseline, the
 * 22 px kicker and the 32 px title at their own size (cf. the frozen SVG:
 * kicker baseline `headerY + 16 + 22`, title `+ 32`, subtitle `+ 22`).
 */

/**
 * Versioned card anatomy (DE-1). `"v1"` is the frozen `460 × 200` box every
 * existing view keeps; `"v2"` is the compact `352 × 154` default new views
 * pin. A view pins one anatomy; geometry is selected per box, never patched
 * in place. The engine default stays `"v1"` so unpinned views do not move;
 * `createView` pins `"v2"` for genuinely new views.
 */
export type DiagramAnatomy = "v1" | "v2";

/** Frozen card geometry, in card pixels (spec §5.3, Appendix A). */
export const CARD_GEOMETRY = {
  width: 460,
  height: 200,
  borderWidth: 2,
  accentWidth: 8,
  padding: 8,
  /** Card left edge → header icon left edge (accent 8 + padding 8). */
  headerInset: 16,
  iconSize: 70,
  iconTextGap: 6,
  kicker: { size: 22, weight: 400, lineHeight: 1.3, letterSpacingEm: 0.04 },
  title: { size: 32, weight: 700, lineHeight: 1.3 },
  /** Header row → body block. */
  gap: 6,
  body: { size: 24, weight: 400, lineHeight: 1.3 },
  /**
   * Edge-label text (BF-6): 18px so one line plus margins fits the 32px
   * gutter cap (22 + 2 × 4 = 30 ≤ 32). Mirrors the
   * `diagramScene.edgeLabelFontSize` / `edgeLabelLineHeight` tokens;
   * additive, frozen card sizes unchanged.
   */
  edgeLabel: { size: 18, weight: 400, lineHeight: 22 / 18 },
  /** Accent-bar left edge → first body glyph. */
  bodyInsetFromBar: 14,
  ruleHeight: 1,
  ruleMargin: 4,
  ruleInsetStart: 16,
  ruleInsetEnd: 10,
  footer: { size: 24, weight: 700, lineHeight: 1.3 },
  /** Footer text-box bottom → inner edge of the bottom border. */
  footerBottomInset: 9.25,
  /**
   * Title/kicker width reservation when the toggle slot is present
   * (hrpn tints.css `header { padding-right: 66px }`: the 66 px the +/−
   * control needs in the header's inline-end).
   */
  toggleAllocation: 66,
  /** The toggle slot box itself: the 32 px DS IconButton (sm) square. */
  toggleBoxSize: 32,
  toggleInset: 8,
  /**
   * Header text width of a folded card (toggle present, icon present):
   * the owner-pinned 290 px — the hrpn folded-card title width
   * (356 − 66 = 290). Plain cards keep `contentRight − headerTextX`
   * (358 px with the icon).
   */
  foldedHeaderTextWidth: 290,
  /** Card allocations, frozen-box-derived (see module doc). */
  allocatedLines: { kicker: 1, title: 2, body: 2, footer: 1 },
} as const;

/**
 * Compact card geometry (`diagram-anatomy/v2`): `352 × 154` with padding
 * `6`, header inset `12`, accent `6`, icon `52` / gap `4`. Type scale is
 * unchanged (`22 / 32 / 24`). Unlisted leaves keep their v1 values. Title is
 * one line first (owner addendum 8): over-long titles report `card-overflow`
 * instead of growing the box. The folded header width is derived, not
 * pinned: `352 − border 2 − padding 6 − toggle 66 − headerText 68 = 210`.
 */
export const CARD_GEOMETRY_V2 = {
  ...CARD_GEOMETRY,
  width: 352,
  height: 154,
  padding: 6,
  accentWidth: 6,
  headerInset: 12,
  iconSize: 52,
  iconTextGap: 4,
  /** Preserves v1's −2 px body-vs-header offset (`10 − 12 = −2`, matching `14 − 16`). */
  bodyInsetFromBar: 10,
  foldedHeaderTextWidth: 210,
  /** Title on one line first (addendum 8); v1 keeps two lines. */
  allocatedLines: { kicker: 1, title: 1, body: 2, footer: 1 },
} as const;

/** Select the card geometry for a pinned anatomy (default `"v1"`). */
export function anatomyCardGeometry(anatomy: DiagramAnatomy | undefined): typeof CARD_GEOMETRY | typeof CARD_GEOMETRY_V2 {
  return anatomy === "v2" ? CARD_GEOMETRY_V2 : CARD_GEOMETRY;
}

/**
 * Title lines a phone card keeps (design §2, hf-narrow r7 L2b). The narrow card
 * retires its kicker and measures its own height; the title is what carries the
 * card's meaning, so it keeps two lines and the rest is shortened with `…`,
 * never wrapped into a box the phone would have to scroll.
 */
export const NARROW_MOBILE_TITLE_LINES = 2;

/**
 * Owner 02/12 — complete wrapper boxes. A folded container is a COMPLETE
 * card: kicker, full title and description, never shortened with `…`.
 * Its box starts at the anatomy width (460 v1, 352 v2) and widens in
 * `widthStep` steps, up to `maxWidth`, until the kicker fits
 * `kickerLines`, the title `titleLines` and the description fits its line target;
 * past the ceiling the slots keep wrapping and the box grows in height.
 * A short folded container therefore keeps the frozen card box exactly.
 * Component cards never set `complete` and are untouched.
 */
/** A card geometry with its numbers widened (a complete box is sized at run time). */
type WidenGeometry<T> = T extends number ? number : T extends object ? { readonly [K in keyof T]: WidenGeometry<T[K]> } : T;
export type CardGeometry = WidenGeometry<typeof CARD_GEOMETRY>;

export const COMPLETE_CARD_GEOMETRY = {
  maxWidth: 920,
  maxTitleWidth: 1600,
  widthStep: 20,
  kickerLines: 1,
  titleLines: 2,
} as const;

/**
 * Additive per-entity pin carried alongside a governed `EntityPresentation`
 * (structural, never persisted in the governed fragment): the pinned
 * `diagram-anatomy/v1 | v2` for this box. Absent means `"v1"`.
 */
export interface AnatomyPinned {
  readonly anatomy?: DiagramAnatomy;
}

/**
 * Additive alignment pin (DE-1 step 2), same carrying pattern as
 * `AnatomyPinned`: structural, never persisted in the governed fragment.
 * `"left"` keeps the frozen behaviour; `"center"` centres title and body
 * on both axes. Absent means `"left"`.
 */
export interface AlignPinned {
  readonly align?: "left" | "center";
}

/**
 * Effective header/footer alignment for a card or zone:
 * - Absent `align` is always `"left"` (compact `v2` never centres implicitly).
 * - Explicit `"v1"` anatomy (including `fallback-v1`) keeps the frozen 0.41.5
 *   alignment (`"left"`); view-driven centring applies only when a view
 *   explicitly asks `align: "center"` on compact `v2`.
 * - Direct unpinned calls (`anatomy === undefined`) preserve 0.41.5's
 *   `props.align ?? "left"` behaviour.
 */
export function resolveDiagramAlign(
  anatomy: DiagramAnatomy | undefined,
  align: "left" | "center" | undefined,
): "left" | "center" {
  if (anatomy === "v1") return "left";
  return align ?? "left";
}

/**
 * Edge label typography (DC-2a, tokens `diagramScene.edgeLabelFontSize` /
 * `diagramScene.edgeLabelLineHeight`): 18 px on a 22 px line box. One line
 * plus the engine's two 4 px label margins is 30 px, inside the 32 px sibling
 * gap cap; at the 0.30 fit floor it renders at 5.4 CSS px.
 */
export const FLOW_BADGE_GEOMETRY = { size: 16, lineHeight: 20 } as const;
export const EDGE_LABEL_GEOMETRY = { size: 18, weight: 400, lineHeight: 22 } as const;

/** Line box height for a size at 1.3, on the 1/64 px grid. */
export function lineBoxHeight(size: number): number {
  return Math.floor(size * 1.3 * 64) / 64;
}

/**
 * Alphabetic baseline inside a line box starting at `top`, per the kit's
 * glyph bounds: 24 px roles (body/subtitle/footer) sit 22 px above the
 * baseline; the 22 px kicker and the 32 px title at their own size.
 */
export function baselineOf(top: number, size: number): number {
  return top + (size === 24 ? 22 : size);
}

export interface LegacyFooterCaption {
  /** Preserve the historical one-line allocation for this caption. */
  readonly legacyFooterCaption?: boolean;
}

/** Presentation-shaped input (structural subset of `EntityPresentation`,
 *  `diagram-presentation@1` — no import so this module stays dependency-free). */
export interface CardPresentationInput extends LegacyFooterCaption {
  readonly form: "card" | "container" | "legend" | "legend-key";
  readonly text: {
    readonly title?: string;
    readonly kicker?: string;
    readonly body?: string;
    readonly detail?: string;
    readonly subtitle?: string;
    readonly footer?: string;
  };
  readonly icon?: string;
  readonly categoryRef?: string;
  /** Neutral status prop: drawn as a dashed border, independent of tint. */
  readonly proposed?: boolean;
  /**
   * Pinned card anatomy (`diagram-anatomy/v1 | v2`). Absent means `"v1"`;
   * a view pins `"v2"` for the compact box.
   */
  readonly anatomy?: DiagramAnatomy;
  /**
   * Additive alignment pin (DE-1 step 2, `AnatomyPinned` pattern):
   * `"center"` centres title and body on both axes. Absent means `"left"`.
   */
  readonly align?: "left" | "center";
}

/** Resolved glyph path data (structural twin of the `diagram-icons`
 *  registry record — no import so the barrel never resolves that graph). */
export interface DiagramGlyphPaths {
  readonly face: string;
  readonly line?: string;
  readonly darkLine?: true;
  readonly text?: string;
  readonly severity?: "info";
  readonly reason?: "truncated" | "fallback-v1";
  readonly hiddenLength?: number;
}

export interface DiagramCardToggle {
  readonly collapsed: boolean;
  readonly label: string;
  /**
   * Host wiring (Svelte `DiagramCard` calls it; the static SVG renderer
   * ignores it). Kept on the shared type so both renderers accept the same
   * toggle value.
   */
  readonly onToggle?: () => void;
}

export interface DiagramCardTonePaint {
  readonly accent: string;
  readonly border: string;
  readonly zoneSurface?: string;
  readonly zoneBorder?: string;
}

export interface DiagramCardProps extends LegacyFooterCaption {
  /** Wrap every populated slot and grow the card vertically for portrait layout. */
  readonly completeText?: boolean;
  /** Legacy sizing hints; component cards keep the fixed token geometry (A14). */
  readonly autoSize?: boolean;
  readonly height?: number;
  readonly entityId: string;
  readonly kicker?: string;
  /**
   * hf-narrow L6d/L6e: the zone kicker the phone narrow path retires from the
   * header, arriving on the collapsed zone card. It is never painted as a line
   * — the 22 px kicker was the smallest text of the drawing — but it stays the
   * first line of the card's accessible name and tooltip (`cardFullText`), so
   * retiring it visually never removes it from the scene.
   */
  readonly kickerTitle?: string;
  readonly title: string;
  /** Body lines in order; trailing `detailCount` lines render secondary. */
  readonly body: readonly string[];
  readonly detailCount?: number;
  readonly footer?: string;
  readonly icon?: string;
  readonly iconGlyph?: DiagramGlyphPaths;
  readonly tone?: string;
  readonly tonePaint?: DiagramCardTonePaint;
  /**
   * Neutral status prop: `true` draws the border dashed (owner criterion:
   * a proposed state is always dashed), independently of `tone` — the tint
   * stays host-supplied legend meaning.
   */
  readonly proposed?: boolean;
  readonly toggle?: DiagramCardToggle;
  /**
   * Owner variant: `"center"` centres the kicker/title/footer text slots
   * horizontally inside their frozen allocations (same 460 × 200 box). The
   * body block is always centred — horizontally and vertically — inside
   * the remaining body box. Default `"left"`.
   */
  readonly align?: "left" | "center";
  /**
   * Body rendering mode. `"leaf"` (default): function/detail lines at the
   * body inset, centred horizontally and vertically inside the remaining
   * body box. `"subtitle"`: the collapsed-zone subtitle — wrapped at the
   * frozen 396 px measure and centred the same way inside the card body
   * area (§6.2.1).
   */
  readonly bodyMode?: "leaf" | "subtitle";
  /**
   * Pinned card anatomy (`diagram-anatomy/v1 | v2`). Absent means `"v1"`;
   * `"v2"` selects the compact `352 × 154` box.
   */
  readonly anatomy?: DiagramAnatomy;
  /**
   * Zone depth surface, set only for zone-collapsed cards (a folded zone
   * keeps its depth background). Leaf cards never set it: their semantic
   * tints are unchanged. Hosts paint the matching zone surface token.
   */
  readonly surface?: ZoneDepthSurface;
  /**
   * Owner 02/12 — complete wrapper boxes: a folded CONTAINER card shows the
   * kicker, the full title and the description, wrapped and never shortened
   * with `…`. The box widens (`COMPLETE_CARD_GEOMETRY`) then grows in height
   * to hold them. Only `zoneCollapsedCardProps` sets it: component cards keep
   * the frozen box and the frozen slot allocations.
   */
  readonly complete?: "description" | "subtitle";
  /** Width already reserved by scene placement for a complete folded card. */
  readonly foldedWidth?: number;
  /**
   * Phone card anatomy (design §2, hf-narrow r7 L2b): the kicker line is folded
   * away and the secondary line with it, so the smallest text the card paints is
   * its **body**; the box is then the height those lines need instead of a
   * pinned `154`/`200`, which is what lets seven zones fit a 9:16 frame.
   *
   * Only a paired phone drawing sets it (`NarrowProfilePlan` accepted and the
   * host opted in), never a wide view (design §7: "ne pas compacter les cartes
   * sans appariement effectif").
   */
  readonly narrowMobile?: boolean;
  /**
   * Width the scene measured for this card, when it is not the anatomy width
   * (design §1/§2, hf-narrow r7 L5). A paired phone row lays its cards out at
   * the width the corridor budget affords, so the card must wrap and measure its
   * lines at that width instead of the pinned `460`/`352` and overflow the zone
   * frame it sits in. The static painter has always passed it (`cardPropsAt`);
   * the DOM hosts now do too, and only where the engine measured a phone card.
   */
  readonly width?: number;
}

export type CardResolveResult =
  | { readonly kind: "card"; readonly props: DiagramCardProps }
  | { readonly kind: "label" };

export interface ProjectCardOptions {
  readonly entityId: string;
  readonly toggle?: DiagramCardToggle;
  readonly resolveGlyph?: (name: string) => DiagramGlyphPaths | undefined;
  /**
   * Fallback anatomy when the presentation pins none. Absent means `"v1"`;
   * scene entry points for new views pass `"v2"`.
   */
  readonly anatomy?: DiagramAnatomy;
  /**
   * Fallback alignment when the presentation pins none. Absent means
   * `"left"`; centred scenes pass `"center"`.
   */
  readonly align?: "left" | "center";
  /**
   * Phone card anatomy (design §2, hf-narrow r7 L2b): the projection drops the
   * kicker line and the secondary (`detail`) line, so the card paints its title
   * and its body only and the body becomes the smallest text of the drawing.
   * The measurer and every painter pass the same flag, so the box a level was
   * measured with is the box it paints in.
   */
  readonly narrowMobile?: boolean;
}

/**
 * Shared `EntityPresentation` → props projection (§4.2), consumed by both
 * renderers. A missing presentation entry (or a non-card form, or no title)
 * resolves to `{ kind: "label" }`: the host renders a simple label node and
 * no card (L-R12). The glyph name maps through the injected resolver, which
 * the `diagram-render` subpath wires to the icon registry; a name with no
 * record yields no glyph and the layout raises `card-icon-unknown`.
 */
export function projectCardProps(
  presentation: CardPresentationInput | undefined,
  opts: ProjectCardOptions,
): CardResolveResult {
  if (presentation === undefined || presentation.form !== "card") return { kind: "label" };
  const title = presentation.text.title ?? "";
  if (title === "") return { kind: "label" };
  const mobile = opts.narrowMobile === true;
  const bodyLines: string[] = [];
  if (presentation.text.body !== undefined && presentation.text.body !== "") {
    bodyLines.push(presentation.text.body);
  }
  let detailCount = 0;
  if (presentation.text.detail !== undefined && presentation.text.detail !== "") {
    bodyLines.push(presentation.text.detail);
    detailCount = 1;
  }
  const icon = presentation.icon ?? "base";
  return {
    kind: "card",
    props: {
      entityId: opts.entityId,
      ...(presentation.text.kicker === undefined || presentation.text.kicker === ""
        ? {}
        : { kicker: presentation.text.kicker }),
      title,
      body: bodyLines,
      ...(detailCount === 0 ? {} : { detailCount }),
      ...(presentation.text.footer === undefined || presentation.text.footer === ""
        ? {}
        : { footer: presentation.text.footer, ...(presentation.legacyFooterCaption === true ? { legacyFooterCaption: true } : {}) }),
      ...(icon === undefined ? {} : { icon }),
      ...(icon === undefined || opts.resolveGlyph === undefined
        ? {}
        : (() => {
            const glyph = opts.resolveGlyph(icon);
            return glyph === undefined ? {} : { iconGlyph: glyph };
          })()),
      ...(presentation.categoryRef === undefined ? {} : { tone: presentation.categoryRef }),
      ...(presentation.proposed === undefined ? {} : { proposed: presentation.proposed }),
      ...(opts.toggle === undefined ? {} : { toggle: opts.toggle }),
      ...(() => {
        const anatomy = presentation.anatomy ?? opts.anatomy;
        return anatomy === undefined ? {} : { anatomy };
      })(),
      ...(() => {
        const align = presentation.align ?? opts.align;
        return align === undefined ? {} : { align };
      })(),
      ...(mobile ? { narrowMobile: true } : {}),
    },
  };
}

/** Text wrapping injected by the host (the shipped `LineMeasurer` in
 *  production; a deterministic greedy wrapper in tests). `tooWide` is true
 *  when an emitted line exceeds `availableWidth` (typically one unbreakable
 *  word wider than the allocation) — the layout raises `card-overflow` for
 *  it exactly like for a line-count overflow (DC-D4). `lineWidths` carries
 *  the measured width of every emitted line so horizontal overflow is
 *  reported as `neededPx > allocatedPx` (Astra J4); hosts injecting a
 *  measurer without per-line widths still get the line-count diagnostic. */
export interface CardMeasuredText {
  readonly lines: readonly string[];
  readonly tooWide: boolean;
  readonly lineWidths?: readonly number[];
  /** Font line box supplied by a rendered-font measurer, in role pixels. */
  readonly lineHeight?: number;
}

export type CardLineMeasure = (
  text: string,
  role: "kicker" | "title" | "body" | "footer",
  availableWidth: number,
  allocatedLines: number,
) => CardMeasuredText;

/** The same deterministic wrapper with widths supplied by a mounted host. */
export function createCardMeasure(
  widthOf: (text: string, role: "kicker" | "title" | "body" | "footer") => number,
  version: string,
  breakWords = false,
  lineHeightOf?: (role: "kicker" | "title" | "body" | "footer") => number | undefined,
): CardLineMeasure {
  return Object.assign((text: string, role: "kicker" | "title" | "body" | "footer", availableWidth: number) => {
    const lines: string[] = [];
    let tooWide = false;
    for (const paragraph of text.split("\n")) {
      let line = "";
      let spaced = false;
      for (const token of paragraph.match(/\s+|[^\s·/_.-]+[·/_.-]?|[·/_.-]/gu) ?? []) {
        if (/^\s+$/.test(token)) { spaced = true; continue; }
        const join = spaced && line !== "" ? " " : "";
        spaced = false;
        const candidate = line + join + token;
        if (line !== "" && widthOf(candidate, role) > availableWidth) { lines.push(line); line = ""; }
        if (breakWords && widthOf(token, role) > availableWidth) {
          for (const char of token) {
            if (line !== "" && widthOf(line + char, role) > availableWidth) { lines.push(line); line = ""; }
            line += char;
            if (widthOf(char, role) > availableWidth) tooWide = true;
          }
        } else {
          line = line === "" ? token : candidate;
          if (widthOf(token, role) > availableWidth) tooWide = true;
        }
      }
      if (line !== "") lines.push(line);
    }
    const lineHeight = lineHeightOf?.(role);
    return { lines, tooWide, lineWidths: lines.map(line => widthOf(line, role)), ...(lineHeight === undefined ? {} : { lineHeight }) };
  }, { version });
}

/** Scene cards can reserve additional lines for long identifiers. */
export function sceneCardMeasure(measure: CardLineMeasure): CardLineMeasure {
  const version = (measure as { readonly version?: string }).version;
  if (version?.endsWith(":scene-wrap") || measure("Mm09", "body", 1000, 1).lineWidths === undefined) return measure;
  return createCardMeasure((text, role) => {
    const measured = measure(text, role, Number.MAX_SAFE_INTEGER, Number.MAX_SAFE_INTEGER);
    const width = Math.max(0, ...(measured.lineWidths ?? [text.length * CARD_GEOMETRY[role].size]));
    return measure === defaultCardMeasure ? (width === 0 ? 0 : (width - 2) * CARD_FALLBACK_WIDTH_FACTOR + 2) : width;
  }, `${version ?? "inter-fallback-1.12-v2"}:scene-wrap`, true, role => measure("Mg", role, 1000, 1).lineHeight);
}

/**
 * Pinned per-character advances at 1 px (data, not code).
 *
 * Source: the pinned kit 'governance-font-metrics.js' (browser-measured
 * Inter 400 advances for body/kicker, Dossier Inter 700 advances for
 * title/footer — the same tables the reference layout wraps against).
 * The DS default measurer consumes them so static strings wrap exactly
 * where the reference wraps; production hosts inject their measured
 * LineMeasurer (Inter-stack advances) instead. Measurer version:
 * 'pinned-kit-1px'. Missing glyphs fall back to 0.7 em (the kit's
 * unknown-glyph advance).
 */
const CARD_ADVANCES_TITLE: Readonly<Record<string, number>> = {
  "0": 0.67,
  "1": 0.43,
  "2": 0.63,
  "3": 0.65,
  "4": 0.68,
  "5": 0.62,
  "6": 0.65,
  "7": 0.58,
  "8": 0.65,
  "9": 0.65,
  "\n": 0.24,
  " ": 0.24,
  "\"": 0.55,
  "#": 0.65,
  "%": 1.02,
  "&": 0.67,
  "'": 0.34,
  "(": 0.38,
  ")": 0.38,
  "*": 0.56,
  "+": 0.68,
  ",": 0.33,
  "-": 0.47,
  ".": 0.33,
  "/": 0.39,
  ":": 0.33,
  ";": 0.34,
  "<": 0.68,
  "=": 0.68,
  ">": 0.68,
  "@": 1.02,
  "A": 0.75,
  "B": 0.66,
  "C": 0.74,
  "D": 0.72,
  "E": 0.61,
  "F": 0.59,
  "G": 0.75,
  "H": 0.75,
  "I": 0.28,
  "J": 0.58,
  "K": 0.72,
  "L": 0.57,
  "M": 0.93,
  "N": 0.76,
  "O": 0.77,
  "P": 0.65,
  "Q": 0.78,
  "R": 0.66,
  "S": 0.65,
  "T": 0.67,
  "U": 0.73,
  "V": 0.75,
  "W": 1.04,
  "X": 0.74,
  "Y": 0.73,
  "Z": 0.66,
  "[": 0.38,
  "\\": 0.39,
  "]": 0.38,
  "_": 0.48,
  "a": 0.58,
  "b": 0.63,
  "c": 0.59,
  "d": 0.63,
  "e": 0.6,
  "f": 0.4,
  "g": 0.63,
  "h": 0.62,
  "i": 0.27,
  "j": 0.27,
  "k": 0.58,
  "l": 0.27,
  "m": 0.91,
  "n": 0.62,
  "o": 0.61,
  "p": 0.63,
  "q": 0.63,
  "r": 0.41,
  "s": 0.56,
  "t": 0.37,
  "u": 0.62,
  "v": 0.6,
  "w": 0.85,
  "x": 0.58,
  "y": 0.6,
  "z": 0.57,
  "{": 0.47,
  "}": 0.47,
  "§": 0.57,
  "«": 0.66,
  "·": 0.33,
  "»": 0.66,
  "À": 0.75,
  "Ç": 0.74,
  "È": 0.61,
  "É": 0.61,
  "×": 0.68,
  "à": 0.58,
  "â": 0.58,
  "ç": 0.59,
  "è": 0.6,
  "é": 0.6,
  "ê": 0.6,
  "î": 0.27,
  "ô": 0.61,
  "ù": 0.62,
  "–": 0.5,
  "’": 0.31,
  "\u2026": 1,
  "→": 1,
  "↔": 1,
  "≠": 0.83203,
  "≥": 0.83203
};
const CARD_ADVANCES_BODY: Readonly<Record<string, number>> = {
  "0": 0.59961,
  "1": 0.59961,
  "2": 0.59961,
  "3": 0.59961,
  "4": 0.59961,
  "5": 0.59961,
  "6": 0.59961,
  "7": 0.59961,
  "8": 0.59961,
  "9": 0.59961,
  "\n": 0.2998,
  " ": 0.2998,
  "\"": 0.45996,
  "#": 0.59961,
  "%": 0.69922,
  "&": 0.67969,
  "'": 0.2998,
  "(": 0.2998,
  ")": 0.2998,
  "*": 0.59961,
  "+": 0.59961,
  ",": 0.2998,
  "-": 0.2998,
  ".": 0.2998,
  "/": 0.51953,
  ":": 0.2998,
  ";": 0.2998,
  "<": 0.59961,
  "=": 0.59961,
  ">": 0.59961,
  "@": 0.7998,
  "A": 0.55957,
  "B": 0.61914,
  "C": 0.61914,
  "D": 0.65918,
  "E": 0.55957,
  "F": 0.47949,
  "G": 0.65918,
  "H": 0.65918,
  "I": 0.25977,
  "J": 0.39941,
  "K": 0.61914,
  "L": 0.5,
  "M": 0.81934,
  "N": 0.65918,
  "O": 0.65918,
  "P": 0.55957,
  "Q": 0.65918,
  "R": 0.61914,
  "S": 0.61914,
  "T": 0.5,
  "U": 0.63965,
  "V": 0.55957,
  "W": 0.81934,
  "X": 0.53906,
  "Y": 0.55957,
  "Z": 0.53906,
  "[": 0.2998,
  "\\": 0.51953,
  "]": 0.2998,
  "_": 0.5,
  "a": 0.53906,
  "b": 0.53906,
  "c": 0.47949,
  "d": 0.53906,
  "e": 0.53906,
  "f": 0.2998,
  "g": 0.5,
  "h": 0.53906,
  "i": 0.23926,
  "j": 0.21973,
  "k": 0.5,
  "l": 0.23926,
  "m": 0.81934,
  "n": 0.53906,
  "o": 0.53906,
  "p": 0.53906,
  "q": 0.53906,
  "r": 0.31934,
  "s": 0.51953,
  "t": 0.31934,
  "u": 0.53906,
  "v": 0.43945,
  "w": 0.65918,
  "x": 0.43945,
  "y": 0.41992,
  "z": 0.41992,
  "{": 0.2998,
  "}": 0.2998,
  "§": 0.59961,
  "«": 0.39941,
  "·": 0.23926,
  "»": 0.39941,
  "À": 0.55957,
  "Ç": 0.61914,
  "È": 0.55957,
  "É": 0.55957,
  "×": 0.59961,
  "à": 0.53906,
  "â": 0.53906,
  "ç": 0.47949,
  "è": 0.53906,
  "é": 0.53906,
  "ê": 0.53906,
  "î": 0.23926,
  "ô": 0.53906,
  "ù": 0.53906,
  "–": 0.55566,
  "’": 0.22168,
  "\u2026": 1,
  "→": 1,
  "↔": 1,
  "≠": 0.83203,
  "≥": 0.83203
};

/**
 * Deterministic greedy wrapper over the pinned per-character advances.
 * Production hosts inject their measured ‘LineMeasurer’; tests and
 * static strings use this. It mirrors the frozen reference measurer
 * (`cardTextWidth`/`wrapText` of the pinned kit): every candidate line is
 * measured as a whole — `sum(advance × size) + 2` px safety — with the
 * unknown-glyph fallback at 0.7 em, and the kicker is uppercased and
 * tracked at 0.04 em before lookup (the kicker renders uppercase with
 * `letter-spacing: 0.04em`). Corpus fixtures wrap exactly where the
 * reference wraps; overflow fixtures overflow under every metric.
 */
export const CARD_FALLBACK_WIDTH_FACTOR = 1.12;
export const DEFAULT_CARD_MEASURER_VERSION = "inter-fallback-1.12-v2";

export function defaultCardMeasure(
  text: string,
  role: "kicker" | "title" | "body" | "footer",
  availableWidth: number,
): CardMeasuredText {
  const size =
    role === "kicker"
      ? CARD_GEOMETRY.kicker.size
      : role === "title"
        ? CARD_GEOMETRY.title.size
        : role === "footer"
          ? CARD_GEOMETRY.footer.size
          : CARD_GEOMETRY.body.size;
  const table = role === "title" || role === "footer" ? CARD_ADVANCES_TITLE : CARD_ADVANCES_BODY;
  const letterSpacing = role === "kicker" ? size * CARD_GEOMETRY.kicker.letterSpacingEm : 0;
  const measureString = (value: string): number => {
    if (value.length === 0) return 0;
    const normalized = role === "kicker" ? value.toUpperCase() : value;
    let sum = 0;
    for (const char of normalized) {
      sum += (table[char] ?? 0.7) * size + letterSpacing;
    }
    return sum + 2;
  };
  return createCardMeasure(measureString, DEFAULT_CARD_MEASURER_VERSION, true)(text, role, availableWidth, Number.MAX_SAFE_INTEGER);
}

/**
 * Structural twin of the `diagram-canvas` `MeasureRequest` (no import —
 * this module stays dependency-free): every canvas `TextRole` is listed,
 * so a `(request: CardMeasureRequest) => CardLineLayout` function is
 * assignable to the canvas `LineMeasurer` without a cast.
 */
export interface CardMeasureRequest {
  readonly text: string;
  readonly role: "kicker" | "title" | "body" | "footer" | "subtitle" | "detail" | "legend-label" | "edge-label" | "flow-badge";
  readonly availableWidth: number;
  readonly allocatedLines: number;
  readonly folded?: boolean;
}

/** Structural twin of the `diagram-canvas` `LineLayout`. */
export interface CardLineLayout {
  readonly lines: readonly string[];
  readonly width: number;
  readonly height: number;
  readonly overflow: boolean;
}

/**
 * Bridge from the card measurer to the canvas `LineMeasurer` shape: a host
 * pairing `diagram-canvas` with these renderers passes `cardLineMeasurer()`
 * straight as the injected `LineMeasurer` — no adapter, no role cast.
 * Every canvas role maps onto the card role with the same font size
 * (subtitle, detail and legend-label measure as body), `width` is the
 * widest emitted line, `height` the line count at the role's line box, and
 * `overflow` reports a too-wide line or a line-count overflow.
 *
 * The edge label has its own size (`EDGE_LABEL_GEOMETRY`, 18 px on 22 px):
 * it is the body face scaled by 18/24. The injected measure only knows the
 * four card roles, so the label is wrapped as body text in a width scaled up
 * by 24/18 and its line widths are scaled back down — advances are linear in
 * the font size, so this is the 18 px measurement.
 */
export function cardLineMeasurer(
  measure: CardLineMeasure = defaultCardMeasure,
): ((request: CardMeasureRequest) => CardLineLayout) & { readonly version?: string } {
  return Object.assign((request: CardMeasureRequest) => {
    const role: "kicker" | "title" | "body" | "footer" =
      request.role === "kicker" || request.role === "title" || request.role === "footer"
        ? request.role
        : "body";
    if (request.role === "edge-label" || request.role === "flow-badge") {
      const labelSize = request.role === "flow-badge" ? FLOW_BADGE_GEOMETRY.size : EDGE_LABEL_GEOMETRY.size;
      const labelHeight = request.role === "flow-badge" ? FLOW_BADGE_GEOMETRY.lineHeight : EDGE_LABEL_GEOMETRY.lineHeight;
      const scale = labelSize / CARD_GEOMETRY.body.size;
      const label = measure(request.text, "body", request.availableWidth / scale, request.allocatedLines);
      return {
        lines: label.lines,
        width:
          label.lineWidths === undefined ? request.availableWidth : Math.max(0, ...label.lineWidths) * scale,
        height: label.lines.length * Math.max(labelHeight, (label.lineHeight ?? 0) * scale),
        overflow: label.tooWide || label.lines.length > request.allocatedLines,
      };
    }
    const measured = measure(request.text, role, request.availableWidth, request.allocatedLines);
    const size =
      role === "kicker"
        ? CARD_GEOMETRY.kicker.size
        : role === "title"
          ? CARD_GEOMETRY.title.size
          : CARD_GEOMETRY.body.size;
    const widest =
      measured.lineWidths === undefined
        ? request.availableWidth
        : Math.max(0, ...measured.lineWidths);
    return {
      lines: measured.lines,
      width: widest,
      height: measured.lines.length * lineBoxHeight(size),
      overflow: measured.tooWide || measured.lines.length > request.allocatedLines,
    };
  }, { version: (measure as { readonly version?: string }).version ?? DEFAULT_CARD_MEASURER_VERSION });
}

/** Use the scene's line metrics, optionally retaining an existing measurer for other slots. */
export function cardMeasureFromLines(
  measure: (request: CardMeasureRequest & { folded: boolean }) => CardLineLayout,
  folded: boolean,
  otherSlots?: CardLineMeasure,
): CardLineMeasure {
  return (text, role, availableWidth, allocatedLines) => {
    if (role !== "footer" && otherSlots !== undefined) return otherSlots(text, role, availableWidth, allocatedLines);
    const layout = measure({ text, role, availableWidth, allocatedLines, folded });
    return { lines: layout.lines, lineWidths: layout.lines.map(() => layout.width),
      tooWide: layout.width > availableWidth || (role === "footer" && layout.overflow) };
  };
}

export interface LaidOutLine {
  readonly text: string;
  /** Anchor x: start edge for `"start"`, centre for `"middle"` (align variant). */
  readonly x: number;
  readonly baseline: number;
  readonly size: number;
  readonly weight: number;
  readonly secondary: boolean;
  readonly anchor: "start" | "middle";
}

export interface CardDiagnostic {
  readonly code: "card-overflow" | "card-icon-unknown" | "card-icon-missing" | "card-grown";
  readonly slot: string;
  readonly entityId: string;
  readonly neededPx: number;
  readonly allocatedPx: number;
  /**
   * Original, unwrapped slot text, retained alongside hard-cap diagnostics.
   */
  readonly text?: string;
  readonly severity?: "info";
  readonly reason?: "truncated" | "fallback-v1";
  readonly hiddenLength?: number;
}

/** First content diagnostic, for reporting only; renderers retain every slot. */
export function firstOverflowDiagnostic<D extends { readonly code: string }>(
  diagnostics: readonly D[],
): D | undefined {
  return diagnostics.find(diagnostic => diagnostic.code === "card-overflow" || diagnostic.code === "zone-overflow");
}

/**
 * Optional-slot header geometry, derived ONCE here and applied identically
 * by `layoutCard`, `layoutZone`, `renderCardSvg`/`renderZoneSvg` and the
 * Svelte header row (review pass 2, item 10). The 70 px icon floor applies
 * only when the icon slot is present: without an icon the header row is
 * exactly the kicker + title line boxes, so the body/subtitle start no
 * longer jumps by ~28 px between the model and the Svelte header. With an
 * icon, both the icon and the text band are centred in the block — the same
 * `align-items: center` the Svelte header row paints.
 */
export interface HeaderSlotGeometry {
  readonly kickerHeight: number;
  readonly titleHeight: number;
  /** Kicker + title line-box height (0 when both slots are omitted). */
  readonly contentHeight: number;
  /** Header row height: `max(icon 70, content)` with icon, `content` without. */
  readonly blockHeight: number;
  /** Text band top, relative to the block top: centred in the block. */
  readonly textTopOffset: number;
  /** Icon top, relative to the block top: centred in the block (0 without icon). */
  readonly iconTopOffset: number;
}

export function headerSlotGeometry(opts: {
  readonly hasIcon: boolean;
  readonly kickerLines: number;
  readonly titleLines: number;
  /** Icon floor for the block height; defaults to the v1 `70`. */
  readonly iconSize?: number;
}): HeaderSlotGeometry {
  const g = CARD_GEOMETRY;
  const kickerHeight = lineBoxHeight(g.kicker.size);
  const titleHeight = lineBoxHeight(g.title.size);
  const contentHeight = opts.kickerLines * kickerHeight + opts.titleLines * titleHeight;
  const iconSize = opts.iconSize ?? g.iconSize;
  const blockHeight = opts.hasIcon ? Math.max(iconSize, contentHeight) : contentHeight;
  return {
    kickerHeight,
    titleHeight,
    contentHeight,
    blockHeight,
    textTopOffset: (blockHeight - contentHeight) / 2,
    iconTopOffset: opts.hasIcon ? (blockHeight - iconSize) / 2 : 0,
  };
}


/** Wrap an unbroken identifier too, keeping every measured line. */
function wrapCompleteSlot(text: string, role: Parameters<CardLineMeasure>[1], width: number, measure: CardLineMeasure): readonly string[] {
  const measured = measure(text, role, width, Number.MAX_SAFE_INTEGER);
  if (!measured.tooWide) return measured.lines;

  const wrapper = createCardMeasure((line) => {
    const result = measure(line, role, Number.MAX_SAFE_INTEGER, 1);
    return result.lineWidths?.[0] ?? line.length * CARD_GEOMETRY[role].size;
  }, "complete-slot", true);
  return wrapper(text, role, width, Number.MAX_SAFE_INTEGER).lines;
}

/** Fixed-slot truncation shared by cards and zones (owner A14). */
export function truncateSlot(text: string, role: "kicker" | "title" | "body" | "footer", width: number, budget: number,
  measure: CardLineMeasure, report: (diagnostic: { neededPx: number; allocatedPx: number; text: string; severity: "info"; reason: "truncated"; hiddenLength: number }) => void): string[] {
  const measured = measure(text, role, width, budget);
  const fits = (line: string) => { const value = measure(line, role, width, 1); return !value.tooWide && value.lines.length <= 1 && (value.lineWidths?.[0] ?? width) <= width; };
  const lines = measured.lines.slice(0, budget).map((line, index) => {
    if ((measured.lineWidths?.[index] !== undefined && measured.lineWidths[index]! <= width) || fits(line)) return line;
    return shorten(line);
  });
  function shorten(line: string): string {
    const chars = [...line];
    while (chars.length > 0 && !fits(chars.join('').trimEnd() + '…')) chars.pop();
    const prefix = chars.join('').trimEnd();
    const word = prefix.replace(/\s+\S*$/u, '');
    return (word && word !== prefix ? word : prefix) + '…';
  }
  if (measured.lines.length > budget && lines.length > 0) lines[lines.length - 1] = shorten(lines.at(-1)!.replace(/…$/u, ''));
  if (measured.lines.length > budget || lines.some((line, index) => line !== measured.lines[index])) {
    report({ neededPx: measured.lines.length * lineBoxHeight(CARD_GEOMETRY[role].size), allocatedPx: budget * lineBoxHeight(CARD_GEOMETRY[role].size),
      text, severity: 'info', reason: 'truncated', hiddenLength: Math.max(1, text.length - lines.join(' ').replaceAll('…', '').length) });
  }
  return lines;
}

/** Wrap a package name at a separator when both lines fit, then try a character break.
 *  Shared by cards and by unfolded zones, so a caption reads the same folded or
 *  not: a marked historical caption is the only case that keeps the one-line
 *  allocation. */
function wrapCardFooter(text: string, width: number, measure: CardLineMeasure): readonly string[] {
  const fits = ({ lines, tooWide, lineWidths }: CardMeasuredText) =>
    lines.length <= 1 && !tooWide && (lineWidths?.[0] ?? 0) <= width;
  const singleLine = (line: string) => measure(line, "footer", width, 1);
  const original = singleLine(text);
  if (fits(original)) return original.lines;

  const source = text.trim();
  const split = (offset: number) => [source.slice(0, offset).trimEnd(), source.slice(offset).trimStart()] as const;
  let offset = 0;
  let preferred = 0;
  let hyphen = 0;
  for (const char of source) {
    const next = offset + char.length;
    const [first, second] = split(next);
    if (!fits(singleLine(first))) break;
    offset = next;
    if ((char === "/" || char === "·") && fits(singleLine(second))) preferred = next;
    if (char === "-" && hyphen === 0 && fits(singleLine(second))) hyphen = next;
  }
  const [first, second] = split(preferred || hyphen || offset);
  if (first !== "" && second !== "" && fits(singleLine(second))) return [first, second];
  return wrapCompleteSlot(text, "footer", width, measure);
}

/** Full, untruncated text for tooltips, assistive technology and fallbacks. */
export function cardFullText(props: {
  entityId?: string;
  title: string;
  body: readonly string[];
  kicker?: string | undefined;
  kickerTitle?: string | undefined;
  footer?: string | undefined;
}): string {
  return [props.kicker ?? props.kickerTitle, props.title, ...props.body, props.footer].filter(Boolean).join('\n');
}
export function zoneFullText(props: { entityId?: string; title: string; collapsed?: boolean; subtitle?: string | undefined; description?: string | undefined; kicker?: string | undefined; kickerTitle?: string | undefined; footer?: string | undefined }): string {
  return [props.kicker ?? props.kickerTitle, props.title, props.subtitle, props.description, props.footer].filter(Boolean).join('\n');
}

/**
 * Owner 02/12 (DS-DEFECTS D1) — the description of a container is the same
 * text a card paints as its body: `text.body`, then `text.detail` on its own
 * line. Empty slots give no description.
 */
export function zoneDescriptionOf(text: { readonly body?: string | undefined; readonly detail?: string | undefined } | undefined): string | undefined {
  const parts = [text?.body, text?.detail].filter((part): part is string => part !== undefined && part.trim() !== "");
  return parts.length === 0 ? undefined : parts.join("\n");
}

export interface CardLayout {
  readonly icon: { readonly name: string; readonly glyph: DiagramGlyphPaths };
  readonly box: { readonly width: number; readonly height: number };
  readonly contentTop: number;
  readonly contentRight: number;
  readonly iconBox?: { readonly x: number; readonly y: number; readonly size: number };
  readonly headerTextX: number;
  readonly headerTextWidth: number;
  readonly kicker: readonly LaidOutLine[];
  readonly title: readonly LaidOutLine[];
  readonly headerBlockHeight: number;
  readonly bodyX: number;
  readonly bodyWidth: number;
  /** Body allocation: vertical centring reference for every card body (leaf and `subtitle` alike). */
  readonly bodyArea: { readonly top: number; readonly bottom: number };
  readonly body: readonly LaidOutLine[];
  /** Bottom of the centred body block (`bodyBlockTop + lines * lineBoxHeight`). */
  readonly bodyBottom: number;
  /** Present only when `footer` is set: exactly one rule (§5.4, DH-04). */
  readonly ruleY?: number;
  readonly ruleX1: number;
  readonly ruleX2: number;
  /** Footer lines as measured (wrapped, never joined back), pinned bottom-up. */
  readonly footerLines: readonly LaidOutLine[];
  /** Footer text-box bottom (pinned at `height − border − 9.25`). */
  readonly footerBottom: number;
  readonly toggleBox?: { readonly x: number; readonly y: number; readonly size: number };
  /** Present when a `v2` compact card overflowed and fell back per box to frozen `v1` (`460 × 200`). */
  readonly anatomyFallback?: "v1";
  readonly diagnostics: readonly CardDiagnostic[];
}

/**
 * Sub-pixel slack of a complete slot: a box sized to its text's own measured
 * width and then quantised (e.g. `234.24320000000003` → `234.2432`) must
 * not wrap its text for a rounding error — the old fixed slots turned that
 * case into a spurious ellipsis (DS-DEFECTS D2.4, « h2a… »).
 */
export const WRAP_TOLERANCE = 0.01;

/**
 * Owner 02/12 — a complete slot is never shortened: every measured line is
 * kept, so the full text wraps instead of ending in `…`.
 */
export function wrapSlot(text: string, role: "kicker" | "title" | "body" | "footer", width: number, measure: CardLineMeasure): string[] {
  if (text.trim() === "") return [];
  return [...measure(text, role, width + WRAP_TOLERANCE, Number.MAX_SAFE_INTEGER).lines];
}

/**
 * hf-narrow Fix-3: wrap at word boundaries only (the measurer's break
 * opportunities: spaces and the `·/_.-` separators), never inside a word.
 * A word wider than `width` on its own is shortened with `…` — the last
 * resort, never a mid-word break. Lines are identical to {@link wrapSlot}
 * whenever every word fits. A measurer without per-line widths keeps
 * {@link wrapSlot}.
 */
export function wrapAtWords(text: string, role: "kicker" | "title" | "body" | "footer", width: number, measure: CardLineMeasure): string[] {
  if (text.trim() === "") return [];
  const widthOf = (line: string): number | undefined => measure(line, role, Number.MAX_SAFE_INTEGER, 1).lineWidths?.[0];
  if (widthOf(text) === undefined) return wrapSlot(text, role, width, measure);
  const limit = width + WRAP_TOLERANCE;
  const words = createCardMeasure((line) => widthOf(line) ?? 0, "word-wrap", false);
  return words(text, role, limit, Number.MAX_SAFE_INTEGER).lines.map((line) => {
    if ((widthOf(line) ?? 0) <= limit) return line;
    const chars = [...line];
    while (chars.length > 1 && (widthOf(chars.join("").trimEnd() + "…") ?? 0) > limit) chars.pop();
    return chars.join("").trimEnd() + "…";
  });
}

/**
 * PR #441 L6c: the width of a run at a role, from a measurer that reports
 * per-line widths. `undefined` when the measurer cannot (a caller that
 * supplies only measured `LineMeasurer` output keeps the historical wrap).
 */
function narrowRoleWidthOf(
  role: "kicker" | "title" | "body" | "footer",
  measure: CardLineMeasure,
): NarrowWidthOf | undefined {
  const probe = measure("Mm", role, Number.MAX_SAFE_INTEGER, 1).lineWidths;
  if (probe === undefined) return undefined;
  return (line: string) => measure(line, role, Number.MAX_SAFE_INTEGER, 1).lineWidths?.[0] ?? 0;
}

/**
 * PR #441 L6c (design §2): a fixed slot on the narrow path keeps whole words.
 * `truncateSlot` measured with the scene's word-breaking measurer, so a card
 * title too wide for its box came out as « Composan | ts »; this wraps at the
 * painter’s break opportunities (spaces and the `·/_.-` separators), keeps at
 * most `budget` lines, and cuts the tail with `…` — the same diagnostic
 * `truncateSlot` reported. A measurer without per-line widths keeps
 * {@link truncateSlot}.
 */
function narrowSlotLines(
  text: string,
  role: "kicker" | "title" | "body" | "footer",
  width: number,
  budget: number,
  measure: CardLineMeasure,
  report: (diagnostic: { neededPx: number; allocatedPx: number; text: string; severity: "info"; reason: "truncated"; hiddenLength: number }) => void,
): string[] {
  const widthOf = narrowRoleWidthOf(role, measure);
  if (widthOf === undefined) return truncateSlot(text, role, width, budget, measure, report);
  const wrap = narrowWrapWords(text, width + WRAP_TOLERANCE, budget, widthOf);
  const lines = [...wrap.lines];
  if (wrap.truncated || wrap.overflowing) {
    report({
      neededPx: lines.length * lineBoxHeight(CARD_GEOMETRY[role].size),
      allocatedPx: budget * lineBoxHeight(CARD_GEOMETRY[role].size),
      text,
      severity: "info",
      reason: "truncated",
      hiddenLength: Math.max(1, text.length - lines.join(" ").replaceAll("…", "").length),
    });
  }
  return lines;
}

/**
 * PR #441 L6c (design §2): a zone header on the phone narrow path wraps at
 * spaces, never ends in `…`, and the band grows under it (`headerSlotGeometry`
 * counts the lines). A word wider than the band takes its line whole and the
 * overflow is reported: the engine sizes the zone on
 * {@link narrowHeaderWordPx} and refuses the pair it cannot pay.
 */
function narrowHeaderLines(
  text: string,
  role: "kicker" | "title",
  width: number,
  measure: CardLineMeasure,
  report: (diagnostic: { neededPx: number; allocatedPx: number; text: string; severity: "info"; reason: "truncated"; hiddenLength: number }) => void,
): readonly string[] {
  const widthOf = narrowRoleWidthOf(role, measure);
  if (widthOf === undefined) return wrapAtWords(text, role, width, measure);
  const wrap = narrowWrapWords(text, width + WRAP_TOLERANCE, Number.MAX_SAFE_INTEGER, widthOf);
  const need = Math.max(narrowWidestWord(text, widthOf), narrowMinWidthForLines(text, NARROW_MOBILE_TITLE_LINES, widthOf));
  if (need > width + WRAP_TOLERANCE) {
    report({
      neededPx: need,
      allocatedPx: width,
      text,
      severity: "info",
      reason: "truncated",
      hiddenLength: 0,
    });
  }
  return wrap.lines;
}

/**
 * PR #441 L6c (design §2): the width a title needs, against the band the phone
 * anatomy gives it — the measurement the engine refuses a pair on.
 *
 * The painter never splits a word, so a title that needs more band than its box
 * has is the box's problem: a zone header must fit its widest word *and* its
 * whole text in two lines (it is never cut with `…`), a card title must fit its
 * widest word (a third line is cut at a word boundary). `undefined` when the
 * painted title needs nothing more.
 */
export function narrowTitleOverflow(
  presentation: (CardPresentationInput & ZonePresentationInput & DepthPinned) | undefined,
  opts: {
    readonly entityId: string;
    readonly collapsed: boolean;
    readonly width: number | undefined;
    readonly measure: CardLineMeasure;
    readonly containerPadding?: number;
  },
): { readonly neededPx: number; readonly allocatedPx: number } | undefined {
  if (presentation === undefined) return undefined;
  const title = presentation.text.title ?? "";
  if (title.trim() === "") return undefined;
  const widthOf = narrowRoleWidthOf("title", opts.measure);
  if (widthOf === undefined) return undefined;
  const zone = presentation.form === "container" || presentation.form === "legend";
  const resolvedGlyph = () => ({ face: "" });
  const projected = zone
    ? projectZoneProps(presentation, { entityId: opts.entityId, collapsed: opts.collapsed,
        ...(opts.containerPadding === undefined ? {} : { containerPadding: opts.containerPadding }),
        ...(opts.width === undefined ? {} : { width: opts.width }),
        toggleLabel: "toggle", resolveGlyph: resolvedGlyph, narrowMobile: true })
    : projectCardProps(presentation, { entityId: opts.entityId, resolveGlyph: resolvedGlyph, narrowMobile: true });
  if (projected.kind === "label") return undefined;
  let band = 0;
  if (projected.kind === "zone") {
    const zoneLayout = layoutZone({ ...projected.props, autoSize: true, completeText: true }, opts.measure);
    band = zoneLayout.header?.headerTextWidth ?? zoneLayout.card?.headerTextWidth ?? 0;
  } else {
    const cardLayout = layoutCard({ ...projected.props, autoSize: true, completeText: true,
      ...(opts.width === undefined ? {} : { width: opts.width }) }, opts.measure);
    band = cardLayout.headerTextWidth;
  }
  const needed = Math.max(narrowWidestWord(title, widthOf),
    zone ? narrowMinWidthForLines(title, NARROW_MOBILE_TITLE_LINES, widthOf) : 0);
  return needed > band + WRAP_TOLERANCE ? { neededPx: needed, allocatedPx: band } : undefined;
}

/** Header text start and measure of a card box `width` wide (one derivation for every card). */
function cardHeaderText(
  base: CardGeometry,
  width: number,
  hasIcon: boolean,
  toggle: boolean,
  completeText = false,
): { readonly headerTextX: number; readonly headerTextWidth: number } {
  const contentRight = width - base.borderWidth - base.padding;
  const headerTextX = hasIcon ? base.headerInset + base.iconSize + base.iconTextGap : base.headerInset;
  // Toggle present: the header text keeps the owner-pinned folded width
  // (290 px with the icon — the hrpn folded-card title width 356 − 66);
  // the 66 px reservation covers the +/− control's inline-end room. A
  // complete box wider than the anatomy gives its extra width to the text.
  const toggleWidth = completeText ? base.toggleBoxSize + 2 * base.toggleInset : base.toggleAllocation;
  const headerTextWidth = toggle && hasIcon && !completeText
    ? base.foldedHeaderTextWidth + (width - base.width)
    : contentRight - headerTextX - (toggle ? toggleWidth : 0);
  return { headerTextX, headerTextWidth };
}

/** Body start and measure of a card box `width` wide. */
function cardBodyText(
  g: CardGeometry,
  width: number,
  anatomy: DiagramAnatomy | undefined,
  bodyMode: "leaf" | "subtitle",
): { readonly bodyTextX: number; readonly bodyWidth: number } {
  // bodyInsetFromBar measures accent-bar edge → first glyph (14). In
  // `subtitle` body mode (collapsed zone, §6.2.1) the body is the centred
  // subtitle: wrapped at width − 2 × (collapsedInset + marginInline), the
  // frozen 396 px measure at 460.
  if (bodyMode === "subtitle") {
    const zone = anatomyZoneGeometry(anatomy);
    const bodyWidth = width - 2 * (zone.collapsedInset + zone.collapsedSubtitleMarginInline);
    return { bodyTextX: (width - bodyWidth) / 2, bodyWidth };
  }
  return { bodyTextX: g.bodyInsetFromBar, bodyWidth: width - g.borderWidth - g.padding - g.bodyInsetFromBar };
}

/**
 * Owner 02/12 — the box of a complete card (folded container). Width: the
 * allocated width when supplied. For natural sizing, the anatomy width
 * grows until the slots fit their target line counts or reach their width
 * limit. Height: the anatomy height, grown to the header block, the
 * wrapped description and the footer, so no slot is ever shortened.
 */
function completeCardBox(
  props: DiagramCardProps,
  measure: CardLineMeasure,
  anatomy: DiagramAnatomy | undefined,
  hasIcon: boolean,
  toggle: boolean,
  bodyMode: "leaf" | "subtitle",
): { readonly width: number; readonly height: number } {
  const base: CardGeometry = anatomyCardGeometry(anatomy);
  const c = COMPLETE_CARD_GEOMETRY;
  const targetBodyLines = props.complete === "subtitle" ? base.allocatedLines.body
    : props.body.flatMap((part) => part.split("\n")).length;
  const linesOf = (text: string | undefined, role: "kicker" | "title" | "body", width: number): number =>
    text === undefined ? 0 : wrapSlot(text, role, width, measure).length;
  const countAt = (width: number) => {
    const { headerTextWidth } = cardHeaderText(base, width, hasIcon, toggle, props.completeText);
    const { bodyWidth } = cardBodyText(base, width, anatomy, bodyMode);
    return {
      kicker: linesOf(props.kicker, "kicker", headerTextWidth),
      title: linesOf(props.title, "title", headerTextWidth),
      body: props.body.reduce((sum, line) => sum + linesOf(line, "body", bodyWidth), 0),
    };
  };
  let width = props.foldedWidth ?? base.width;
  let counts = countAt(width);
  const widthLimit = () => counts.title > c.titleLines && props.title.length <= 80 ? c.maxTitleWidth : c.maxWidth;
  while (props.foldedWidth === undefined && width < widthLimit() &&
    (counts.kicker > c.kickerLines || counts.title > c.titleLines || counts.body > targetBodyLines)) {
    width = Math.min(widthLimit(), width + c.widthStep);
    counts = countAt(width);
  }
  const header = headerSlotGeometry({ hasIcon, kickerLines: counts.kicker, titleLines: counts.title, iconSize: base.iconSize });
  const bodyTop = base.borderWidth + base.padding + header.blockHeight + base.gap;
  const footerLines = props.footer === undefined ? 0 : Math.min(base.allocatedLines.footer, Math.max(1, wrapSlot(props.footer, "footer", width - base.borderWidth - base.padding - base.headerInset, measure).length));
  const bottom = props.footer === undefined
    ? base.borderWidth + base.padding
    : base.borderWidth + base.footerBottomInset + footerLines * lineBoxHeight(base.footer.size) + base.ruleHeight + 2 * base.ruleMargin;
  const needed = bodyTop + counts.body * lineBoxHeight(base.body.size) + bottom;
  return { width, height: Math.max(base.height, Math.ceil(needed)) };
}

function layoutCardAt(
  props: DiagramCardProps,
  measure: CardLineMeasure,
  anatomy: DiagramAnatomy | undefined,
  align: "left" | "center",
): CardLayout {
  const icon = props.icon ?? "base";
  const suppressed = icon === "none";
  const missing = !suppressed && props.iconGlyph === undefined && getDiagramGlyph(icon) === undefined;
  props = { ...props, autoSize: props.autoSize ?? true, icon: missing ? "unknown" : icon,
    iconGlyph: suppressed ? { face: "" } : props.iconGlyph ?? getDiagramGlyph(icon) ?? getDiagramGlyph("unknown")! };
  const base: CardGeometry = anatomyCardGeometry(anatomy);
  const diagnostics: CardDiagnostic[] = missing ? [{code:"card-icon-missing",slot:"icon",entityId:props.entityId,neededPx:1,allocatedPx:0}] : [];
  const bodyMode = props.bodyMode ?? "leaf";
  // The icon slot collapses when the glyph is missing (DIF-14): the header
  // text then starts at the content inset and no space is reserved.
  const hasIcon = !suppressed && props.icon !== undefined && props.iconGlyph !== undefined;
  const toggle = props.toggle !== undefined;
  // Owner 02/12 — a complete box (folded container) sizes itself to hold its
  // full text; every other card keeps the frozen anatomy box.
  const complete = props.complete !== undefined;
  // hf-narrow r7 L2b (design §2): the phone card is measured, not pinned. Its
  // height floor drops to zero so `completeHeight` below is the box, and its
  // kicker slot is retired — the body is then the smallest text it paints, which
  // is the size the readability floor prices.
  const mobile = props.narrowMobile === true && props.complete === undefined;
  const pinned: CardGeometry = complete ? { ...base, ...completeCardBox(props, measure, anatomy, hasIcon, toggle, bodyMode) } : base;
  // hf-narrow r7 L5 (design §1): a paired phone row measures its cards at the
  // width the corridor budget affords, so the card must wrap its lines there.
  const sized: CardGeometry = props.width === undefined ? pinned : { ...pinned, width: props.width };
  const g: CardGeometry = mobile ? { ...sized, height: 0 } : sized;
  const contentTop = g.borderWidth + g.padding;
  const contentRight = g.width - g.borderWidth - g.padding;
  const { headerTextX, headerTextWidth } = cardHeaderText(base, g.width, hasIcon, toggle, props.completeText);
  const headerAnchor: "start" | "middle" = align === "center" ? "middle" : "start";
  const headerLineX = align === "center" ? headerTextX + headerTextWidth / 2 : headerTextX;

  const fitSlot = (text: string, role: "kicker" | "title" | "body" | "footer", width: number, budget: number, slot: string = role) => {
    if (props.completeText) return wrapCompleteSlot(text, role, width, measure);
    if (complete && role !== "footer") return wrapSlot(text, role, width, measure);
    return truncateSlot(text, role, width, budget, measure, diagnostic => diagnostics.push({ ...diagnostic, code: "card-overflow", slot, entityId: props.entityId }));
  };

  if (missing) {
    diagnostics.push({
      code: "card-icon-unknown",
      slot: "icon",
      entityId: props.entityId,
      neededPx: 1,
      allocatedPx: 0,
    });
  }

  const kickerTexts = props.kicker === undefined || mobile ? [] : fitSlot(props.kicker, "kicker", headerTextWidth, g.allocatedLines.kicker);
  const footerWidth = contentRight - g.headerInset;
  const footerTexts = props.footer === undefined ? []
    : props.legacyFooterCaption === true && !props.completeText
      ? fitSlot(props.footer, "footer", footerWidth, g.allocatedLines.footer)
      : wrapCardFooter(props.footer, footerWidth, measure);
  const footerHeight = lineBoxHeight(g.footer.size);
  // Grow by the additional line boxes while keeping the rule in place.
  const extraFooterLines = Math.max(0, footerTexts.length - g.allocatedLines.footer);
  // Reserve one body line when content is present; the title still has a
  // maximum of two lines. This keeps every populated card readable at 200.
  const footerReserve = props.footer === undefined ? g.borderWidth + g.padding
    : lineBoxHeight(g.footer.size) + g.ruleHeight + 2 * g.ruleMargin + g.borderWidth + g.footerBottomInset;
  const titleBudget = Math.max(1, Math.min(g.allocatedLines.title, Math.floor((g.height - contentTop - g.gap - footerReserve
    - (props.body.length > 0 ? lineBoxHeight(g.body.size) : 0) - kickerTexts.length * lineBoxHeight(g.kicker.size)) / lineBoxHeight(g.title.size))));
  const titleTexts = mobile
    ? narrowSlotLines(props.title, "title", headerTextWidth, NARROW_MOBILE_TITLE_LINES, measure,
      diagnostic => diagnostics.push({ ...diagnostic, code: "card-overflow", slot: "title", entityId: props.entityId }))
    : fitSlot(props.title, "title", headerTextWidth, titleBudget);
  // Optional slots (review pass 2, item 10): one shared derivation — the
  // 70 px icon floor applies only when the icon is present, and the text
  // band is centred in the block exactly like the Svelte header row.
  // Pass 3: the kicker/title line heights and the icon offset come from the
  // same derivation too — no header geometry is recomputed outside it.
  const headerGeo = headerSlotGeometry({
    hasIcon,
    kickerLines: kickerTexts.length,
    titleLines: titleTexts.length,
    iconSize: g.iconSize,
  });
  const kickerHeight = headerGeo.kickerHeight;
  const titleHeight = headerGeo.titleHeight;
  const headerBlockHeight = headerGeo.blockHeight;
  const textTop = contentTop + headerGeo.textTopOffset;
  // Pass 3, item 11: the icon is centred in the header block exactly like
  // the Svelte header row (align-items: center), so both renderers place it
  // at contentTop + iconTopOffset.
  const iconBox = hasIcon
    ? { x: g.headerInset, y: contentTop + headerGeo.iconTopOffset, size: g.iconSize }
    : undefined;

  const bodyHeight = lineBoxHeight(g.body.size);
  const bodyY = contentTop + headerBlockHeight + g.gap;
  // bodyInsetFromBar measures accent-bar edge → first glyph (14). The accent
  // bar occupies the card's left edge, so the body x is the token value
  // itself — 2 px left of the header icon edge (16). In `subtitle` body mode
  // (collapsed zone, §6.2.1) the body is the centred subtitle: wrapped at the
  // frozen 396 px measure (width − 2 × (collapsedInset + marginInline)).
  const subtitleMode = bodyMode === "subtitle";
  const { bodyTextX, bodyWidth } = cardBodyText(g, g.width, anatomy, bodyMode);
  // The body block is centred horizontally inside its box on every card
  // (owner card-body-centring): each line anchors middle at the box centre.
  const bodyAnchor: "start" | "middle" = "middle";
  const bodyLineX = bodyTextX + bodyWidth / 2;
  /*
   * hf-narrow r7 L2b (design §2): a phone card hides its secondary lines — the
   * detail tail of the body — while the full text stays in the props, so the
   * card keeps the accessible name it always had (cardFullText).
   */
  const bodyLinesForPaint = mobile && (props.detailCount ?? 0) > 0
    ? props.body.slice(0, Math.max(0, props.body.length - (props.detailCount ?? 0)))
    : props.body;
  const wrappedBody: string[] = [];
  let detailLines = 0;
  for (const [bodyIndex, line] of bodyLinesForPaint.entries()) {
    const measured = measure(line, "body", bodyWidth, g.allocatedLines.body);
    wrappedBody.push(...measured.lines);
    if (bodyIndex >= bodyLinesForPaint.length - (props.detailCount ?? 0)) detailLines += measured.lines.length;
  }
  const bodySlot = subtitleMode ? "collapsed-subtitle" : "body";
  const bodySourceText = bodyLinesForPaint.join("\n");
  const completeBody = props.completeText || mobile ? wrapCompleteSlot(bodySourceText, "body", bodyWidth, measure) : undefined;
  const completeHeight = bodyY + (completeBody?.length ?? 0) * bodyHeight
    + (props.footer === undefined
      ? g.borderWidth + g.padding
      : footerReserve + extraFooterLines * footerHeight);
  /*
   * A phone card is measured by the lines it paints (design §1/§2), and the
   * painter then keeps the box the scene sized for it: `props.height` is that
   * box, so the DOM card never grows past its node and never collapses it.
   */
  const height = mobile
    ? Math.max(g.height, props.height ?? 0, completeHeight)
    : props.completeText
      ? Math.max(g.height, props.height ?? 0, completeHeight)
      : g.height + extraFooterLines * footerHeight;
  const footerBottom = height - g.borderWidth - g.footerBottomInset;
  // Footer: wrapped as measured (never joined back), pinned bottom-up — the
  // last line's box bottom sits at footerBottom; the rule stays ruleMargin
  // above the footer block (§5.4). No footer: no rule (DH-04).
  let footerLines: LaidOutLine[] = [];
  let ruleY: number | undefined;
  if (props.footer !== undefined) {
    const footerAnchor: "start" | "middle" = align === "center" ? "middle" : "start";
    const footerLineX = footerAnchor === "middle" ? g.headerInset + footerWidth / 2 : g.headerInset;
    const footerBlockHeight = footerTexts.length * footerHeight;
    footerLines = footerTexts.map((text, index) => ({
      text,
      x: footerLineX,
      baseline: baselineOf(footerBottom - footerBlockHeight + index * footerHeight, g.footer.size),
      size: g.footer.size,
      weight: g.footer.weight,
      secondary: false,
      anchor: footerAnchor,
    }));
    ruleY = footerBottom - footerBlockHeight - g.ruleHeight - g.ruleMargin;
  }
  const bodyAreaBottom =
    ruleY === undefined ? height - g.borderWidth - g.padding : ruleY - g.ruleMargin;
  const bodyBudget = Math.max(0, Math.floor((bodyAreaBottom - bodyY) / bodyHeight));
  const bodyTexts = completeBody ?? fitSlot(bodySourceText, "body", bodyWidth, bodyBudget, bodySlot);
  // The line block is centred vertically inside the remaining body area on
  // every card (owner card-body-centring) — leaf lines exactly like the
  // collapsed-zone subtitle (§6.2.1). A block that fills the area keeps the
  // top-aligned baselines; a shorter block drops by half the spare space.
  const bodyBlockTop =
    bodyY + Math.max(0, (bodyAreaBottom - bodyY - bodyTexts.length * bodyHeight) / 2);
  const detailStart = wrappedBody.length - detailLines;
  const body: LaidOutLine[] = bodyTexts.map((text, index) => ({
    text,
    x: bodyLineX,
    baseline: baselineOf(bodyBlockTop + index * bodyHeight, g.body.size),
    size: g.body.size,
    weight: g.body.weight,
    secondary: !subtitleMode && index >= detailStart && (props.detailCount ?? 0) > 0,
    anchor: bodyAnchor,
  }));
  const bodyBottom = bodyBlockTop + bodyTexts.length * bodyHeight;

  const kicker: LaidOutLine[] = kickerTexts.map((text, index) => ({
    text,
    x: headerLineX,
    baseline: baselineOf(textTop + index * kickerHeight, g.kicker.size),
    size: g.kicker.size,
    weight: g.kicker.weight,
    secondary: true,
    anchor: headerAnchor,
  }));
  // Pass 3, item 10: title placement follows the MEASURED kicker-line
  // presence — an empty or whitespace-only kicker measures zero lines and
  // reserves no line, exactly like the shared header derivation above.
  const titleTop = textTop + kickerTexts.length * kickerHeight;
  const title: LaidOutLine[] = titleTexts.map((text, index) => ({
    text,
    x: headerLineX,
    baseline: baselineOf(titleTop + index * titleHeight, g.title.size),
    size: g.title.size,
    weight: g.title.weight,
    secondary: false,
    anchor: headerAnchor,
  }));

  // Toggle slot: top right of the content box with the card's own margins
  // (hrpn folded-card placement, y = content top = 10 at the frozen values).
  // The slot box is the 32 px IconButton; the 66 px text reservation is
  // carried by headerTextWidth above.
  const toggleBox =
    props.toggle === undefined
      ? undefined
      : {
          x: g.width - g.toggleInset - g.toggleBoxSize,
          y: g.toggleInset,
          size: g.toggleBoxSize,
        };

  return {
    icon: { name: props.icon!, glyph: props.iconGlyph! },
    box: { width: g.width, height },
    contentTop,
    contentRight,
    ...(iconBox === undefined ? {} : { iconBox }),
    headerTextX,
    headerTextWidth,
    kicker,
    title,
    headerBlockHeight,
    bodyX: bodyTextX,
    bodyWidth,
    bodyArea: { top: bodyY, bottom: bodyAreaBottom },
    body,
    bodyBottom,
    ...(ruleY === undefined ? {} : { ruleY }),
    ruleX1: g.ruleInsetStart,
    ruleX2: g.width - g.ruleInsetEnd,
    footerLines,
    footerBottom,
    ...(toggleBox === undefined ? {} : { toggleBox }),
    diagnostics,
  };
}

/**
 * Lay out fixed card slots with measured ellipses and a pinned footer.
 * Informational diagnostics retain the original text and hidden length.
 * Missing glyphs use the visible unknown icon (owner A2/A11).
 * Compact `v2` cards default to `"left"` alignment (centring only when
 * `align: "center"` is explicitly requested on compact `v2`) and fall back
 * per box to frozen `v1` (`460 × 200`, `"left"` header/footer alignment as in
 * 0.41.5) on overflow instead of dropping slots.
 */
export function layoutCard(props: DiagramCardProps, measure: CardLineMeasure): CardLayout {
  const align = resolveDiagramAlign(props.anatomy, props.align);
  const primary = layoutCardAt(props, measure, props.anatomy, align);
  if (props.completeText || props.anatomy !== "v2") return primary;
  if (props.complete !== undefined) {
    // Owner 02/12: a complete (folded container) v2 box stays compact only
    // when its full text fits the compact box untouched; otherwise it falls
    // back per box to the v1 complete box — never to a shortened slot.
    const fits = primary.box.width <= CARD_GEOMETRY_V2.width && primary.box.height === CARD_GEOMETRY_V2.height
      && !primary.diagnostics.some((diagnostic) => diagnostic.code === "card-overflow");
    if (fits) return primary;
    const fallback = layoutCardAt(props, measure, "v1", "left");
    return {
      ...fallback,
      anatomyFallback: "v1",
      diagnostics: [
        ...fallback.diagnostics,
        { code: "card-overflow", slot: "box", entityId: props.entityId, neededPx: primary.box.height, allocatedPx: CARD_GEOMETRY_V2.height, severity: "info", reason: "fallback-v1" },
      ],
    };
  }
  const v2Overflows = primary.diagnostics.filter((diagnostic) => diagnostic.code === "card-overflow");
  if (v2Overflows.length === 0) return primary;
  const fallback = layoutCardAt(props, measure, "v1", "left");
  const stillOverflows = fallback.diagnostics.some((diagnostic) => diagnostic.code === "card-overflow");
  const diagnostics: CardDiagnostic[] = stillOverflows
    ? [...fallback.diagnostics]
    : [
        ...fallback.diagnostics,
        ...v2Overflows.map((diagnostic): CardDiagnostic => ({
          code: "card-overflow",
          slot: diagnostic.slot,
          entityId: diagnostic.entityId,
          neededPx: diagnostic.neededPx,
          allocatedPx: diagnostic.allocatedPx,
          ...(diagnostic.text === undefined ? {} : { text: diagnostic.text }),
          severity: "info",
          reason: "fallback-v1",
        })),
      ];
  return {
    ...fallback,
    anatomyFallback: "v1",
    diagnostics,
  };
}

/* ------------------------------------------------------------------ *
 * DC-2 static half — the wrapping card `DiagramZone` (spec §6).      *
 * Same module, same rules: zero imports, one geometry source.        *
 * ------------------------------------------------------------------ */

/**
 * Frozen zone geometry (spec §6.4). Mirrors the `diagramZone` component
 * tokens (`packages/tokens/src/component.ts`) and the `diagram-canvas`
 * `measure.ts` constants (`CONTENT_INSET 16`, `RULE_GAP 4`,
 * `SUBTITLE_TO_RULE_GAP 4`, `RULE_TO_FIRST_CHILD_GAP 16`,
 * `LAST_CHILD_TO_BOTTOM_GAP 16`, `TOGGLE_ALLOCATION 66`,
 * `FIXED_CARD_WIDTH 460`, `FIXED_CARD_HEIGHT 200`); the token↔constant
 * agreement test asserts the sources agree. Fields shared with the atomic
 * card alias `CARD_GEOMETRY` directly — one geometry source (§5.6).
 */
export const ZONE_GEOMETRY = {
  radius: 0,
  borderWidth: 1.5,
  // Shared with the atomic card by construction (one geometry source §5.6):
  // every field below aliases CARD_GEOMETRY unless the zone frame differs.
  headerInset: CARD_GEOMETRY.headerInset,
  iconSize: CARD_GEOMETRY.iconSize,
  iconTextGap: CARD_GEOMETRY.iconTextGap,
  kicker: CARD_GEOMETRY.kicker,
  title: CARD_GEOMETRY.title,
  subtitle: CARD_GEOMETRY.body,
  /** Rendered title → subtitle gap: alias of the card `gap` (§6.4). */
  subtitleGap: CARD_GEOMETRY.gap,
  headerRuleGap: 4,
  contentInsetTop: spacing.containerPadding,
  contentInsetBottom: spacing.containerPadding,
  contentInsetInline: spacing.containerPadding,
  ruleHeight: CARD_GEOMETRY.ruleHeight,
  ruleMargin: CARD_GEOMETRY.ruleMargin,
  ruleInsetStart: CARD_GEOMETRY.ruleInsetStart,
  ruleInsetEnd: CARD_GEOMETRY.ruleInsetEnd,
  footer: CARD_GEOMETRY.footer,
  footerBottomInset: CARD_GEOMETRY.footerBottomInset,
  toggleAllocation: CARD_GEOMETRY.toggleAllocation,
  toggleBoxSize: CARD_GEOMETRY.toggleBoxSize,
  /**
   * Expanded toggle top inset: the frozen SVG places every zone toggle at
   * `y + 10` (flush under the frame's top edge), while the header band
   * starts at `y + 16`.
   */
  toggleTopInset: CARD_GEOMETRY.toggleInset,
  toggleInset: CARD_GEOMETRY.toggleInset,
  /**
   * Expanded header text inset from the frame's left edge: the kit wraps
   * kicker/title at `width − 178` (icon 16 + 70 + gap 6, toggle room, right
   * inset) — 314 px at the PEOPLE width 492.
   */
  headerTextInset: 178,
  collapsedWidth: CARD_GEOMETRY.width,
  collapsedHeight: CARD_GEOMETRY.height,
  collapsedInset: 16,
  collapsedSubtitleMarginInline: 16,
  allocatedLines: { kicker: 1, title: 2, subtitle: 2, footer: 1 },
} as const;

/**
 * Compact zone geometry (`diagram-anatomy/v2`): the collapsed zone IS the
 * compact card (`352 × 154`, collapsed subtitle measure `352 − 2 × 24 = 304`,
 * preserving v1's ~86 % width ratio); expanded chrome follows the compact
 * insets (header `12`, icon `52`, gap `4`). Unlisted leaves keep v1 values;
 * type scale unchanged.
 */
export const ZONE_GEOMETRY_V2 = {
  ...ZONE_GEOMETRY,
  headerInset: CARD_GEOMETRY_V2.headerInset,
  iconSize: CARD_GEOMETRY_V2.iconSize,
  iconTextGap: CARD_GEOMETRY_V2.iconTextGap,
  /**
   * Expanded header text inset for v2: `12 + 52 + 4 + 86 = 154` so the
   * inline-end toggle reserve stays `86 px` (matching v1) instead of
   * growing to `110 px`.
   */
  headerTextInset: 154,
  collapsedWidth: CARD_GEOMETRY_V2.width,
  collapsedHeight: CARD_GEOMETRY_V2.height,
  collapsedInset: 12,
  collapsedSubtitleMarginInline: 12,
  allocatedLines: { kicker: 1, title: 1, subtitle: 2, footer: 1 },
} as const;

/** Select the zone geometry for a pinned anatomy (default `"v1"`). */
export function anatomyZoneGeometry(anatomy: DiagramAnatomy | undefined): typeof ZONE_GEOMETRY | typeof ZONE_GEOMETRY_V2 {
  return anatomy === "v2" ? ZONE_GEOMETRY_V2 : ZONE_GEOMETRY;
}

/**
 * Owner addendum 1 — one engine rule for alternating zone backgrounds by
 * nesting depth. Even depths (top level first) paint `surface1`, odd depths
 * paint `surface2`; `startParity` is selectable per scene and flips which
 * parity the top level takes. Depth normalises to a non-negative integer;
 * card semantic tints are untouched (leaf cards never read this rule).
 */
export type ZoneDepthSurface = "surface1" | "surface2";

/** Nesting depth of a zone: `0` is the top level. */
export function normalizeZoneDepth(depth: number | undefined): number {
  if (depth === undefined || !Number.isFinite(depth)) return 0;
  return Math.max(0, Math.floor(depth));
}

/** Resolve the depth surface for a zone (default start parity `0`). */
export function zoneDepthSurface(depth: number | undefined, startParity: 0 | 1 = 0): ZoneDepthSurface {
  return (normalizeZoneDepth(depth) + startParity) % 2 === 0 ? "surface1" : "surface2";
}

/** Centred collapsed-subtitle measure (§6.2.1): 460 − 2 × (16 + 16). */
export const COLLAPSED_SUBTITLE_MEASURE =
  ZONE_GEOMETRY.collapsedWidth -
  2 * (ZONE_GEOMETRY.collapsedInset + ZONE_GEOMETRY.collapsedSubtitleMarginInline);

export interface DiagramZoneToggle {
  readonly collapsed: boolean;
  readonly label: string;
  readonly onToggle?: () => void;
}

export interface DiagramZoneProps extends LegacyFooterCaption {
  /** Wrap every populated slot for portrait layout. */
  readonly completeText?: boolean;
  readonly containerPadding?: number;
  readonly autoSize?: boolean;
  /**
   * Pinned zone anatomy (`diagram-anatomy/v1 | v2`). Absent means `"v1"`;
   * `"v2"` selects the compact collapsed `352 × 154` box.
   */
  readonly anatomy?: DiagramAnatomy;
  readonly entityId: string;
  readonly kicker?: string;
  /**
   * hf-narrow L6d (design §1 budget, §2 anatomy): the zone kicker the phone
   * narrow path retires from the header. It is not painted as a line — the
   * 22 px kicker was the smallest text of the drawing, so it set the design
   * scale at `10 / 22` and no two-up row could clear it — but it stays
   * readable in the frame's accessible name, its tooltip (`zoneFullText`) and
   * the static SVG's `aria-description`. `projectZoneProps` fills it, and only
   * on the phone path, so the kicker never disappears from the scene.
   */
  readonly kickerTitle?: string;
  readonly title: string;
  readonly subtitle?: string;
  /**
   * Owner 02/12, complete wrapper boxes (DS-DEFECTS D1): the description a
   * container paints in BOTH states — under the title (and subtitle) across
   * the whole unfolded frame, and as the centred body of the folded card.
   * Never shortened: it wraps and the box reserves every line.
   * `projectZoneProps` fills it from `text.body` / `text.detail`.
   */
  readonly description?: string;
  /**
   * Zone footer, both states (§6.1): folding never changes the footer —
   * collapsed it pins the card rule, expanded it pins at the frame bottom.
   */
  readonly footer?: string;
  readonly icon?: string;
  readonly iconGlyph?: DiagramGlyphPaths;
  readonly tone?: string;
  readonly tonePaint?: DiagramCardTonePaint;
  /** Neutral status prop: dashed border in both states, independent of tint. */
  readonly proposed?: boolean;
  readonly collapsed: boolean;
  readonly toggleLabel?: string;
  /** Owner variant: `"center"` centres every text slot, both states. */
  readonly align?: "left" | "center";
  /**
   * Nesting depth of the zone (owner addendum 1): `0` is the top level.
   * The frame — and the folded card — paint the depth surface from the
   * engine rule. Absent means `0`.
   */
  readonly depth?: number;
  /**
   * Opt-in informational diagnostic (owner addendum 1): when true, a leaf
   * card on a same-colour zone surface reports `zone-surface-same`. Off by
   * default — a fitting child renders with no diagnostics.
   */
  readonly reportSurfaceSame?: boolean;
  /**
   * Selectable start parity for the depth rule: `1` flips which parity the
   * top level takes. Scene-global; absent means `0`.
   */
  readonly depthParityStart?: 0 | 1;
  /**
   * Occurrence box supplied by the host layout. The expanded frame uses
   * `width`/`height`. A folded scene card uses `foldedWidth` when allocated.
   */
  readonly x?: number;
  readonly y?: number;
  readonly width?: number;
  readonly height?: number;
  readonly foldedWidth?: number;
  /**
   * PR #441 L6c (design §2): paint this zone with the phone narrow anatomy —
   * the header wraps at whole words and never ends in `…` (the band grows), and
   * the frame is sized on its widest header word. `projectZoneProps` fills it
   * from the same flag that retires the kicker, so measurement and paint agree.
   */
  readonly narrowMobile?: boolean;
}

/**
 * Collapsed-zone → atomic-card props mapping (§6.2 field table): the
 * subtitle becomes the centred body (`bodyMode: "subtitle"`), the footer
 * pins the rule, the toggle takes the top-right slot. Shared by
 * `layoutZone` and both renderers so the collapsed zone is the card.
 */
export function zoneCollapsedCardProps(props: DiagramZoneProps): DiagramCardProps {
  props = { ...props, icon: props.icon ?? "cluster" };
  // Owner 02/12: the folded card shows the complete box — kicker, full title
  // and description, under the subtitle when the zone carries one, so a
  // folded container never loses a line it shows unfolded.
  const body = [props.subtitle, props.description].filter((line): line is string => line !== undefined && line !== "");
  return {
    ...(props.autoSize === undefined ? {} : { autoSize: props.autoSize }),
    ...(props.height === undefined ? {} : { height: props.height }),
    ...(props.completeText === undefined ? {} : { completeText: props.completeText }),
    ...(props.anatomy === undefined ? {} : { anatomy: props.anatomy }),
    entityId: props.entityId,
    ...(props.kicker === undefined ? {} : { kicker: props.kicker }),
    // hf-narrow L6d/L6e: the retired kicker stays the first line of the folded
    // card’s accessible name (see `cardFullText`), never a painted line.
    ...(props.kickerTitle === undefined ? {} : { kickerTitle: props.kickerTitle }),
    title: props.title,
    body,
    ...(props.footer === undefined ? {} : { footer: props.footer }),
    ...(props.legacyFooterCaption === true ? { legacyFooterCaption: true } : {}),
    ...(props.icon === undefined ? {} : { icon: props.icon }),
    ...(props.iconGlyph === undefined ? {} : { iconGlyph: props.iconGlyph }),
    ...(props.tone === undefined ? {} : { tone: props.tone }),
    ...(props.tonePaint === undefined ? {} : { tonePaint: props.tonePaint }),
    ...(props.proposed === undefined ? {} : { proposed: props.proposed }),
    ...(props.toggleLabel === undefined
      ? {}
      : { toggle: { collapsed: true, label: props.toggleLabel } }),
    ...(props.align === undefined ? {} : { align: props.align }),
    // A folded zone keeps its depth background (owner addendum 1); no pin
    // means no surface key, so unthreaded cards render byte-identical.
    ...((props.depth === undefined && props.depthParityStart === undefined
      ? {}
      : { surface: zoneDepthSurface(props.depth, props.depthParityStart) })),
    // Owner 02/12: the folded container is a complete box like a component
    // card — kicker, full title (wrapped, never shortened) and description.
    complete: props.description === undefined ? "subtitle" : "description",
    ...(props.foldedWidth === undefined ? {} : { foldedWidth: props.foldedWidth }),
    bodyMode: "subtitle",
  };
}

export interface ZoneDiagnostic {
  /**
   * `zone-overflow` / `zone-icon-unknown` are the zone's own; a descendant
   * card or nested zone keeps its own `card-overflow` / `card-icon-unknown`
   * code with its own `entityId` when `renderZoneSvg` aggregates them.
   * `zone-surface-same` is informational and opt-in (owner addendum 1):
   * a leaf card on a same-colour zone, reported only for explicitly
   * composed children when the zone sets `reportSurfaceSame`.
   */
  readonly code: "zone-overflow" | "zone-icon-unknown" | "card-icon-missing" | "zone-grown" | "card-overflow" | "card-icon-unknown" | "card-grown" | "zone-surface-same";
  readonly slot: string;
  readonly entityId: string;
  readonly neededPx: number;
  readonly allocatedPx: number;
  /** Original, unwrapped slot text retained with the diagnostic. */
  readonly text?: string;
  readonly severity?: "info";
  readonly reason?: "truncated" | "fallback-v1";
  readonly hiddenLength?: number;
}

export interface ZoneChildSpec {
  readonly kind: "card" | "zone";
  readonly x: number;
  readonly y: number;
  readonly card?: DiagramCardProps;
  readonly zone?: DiagramZoneProps;
  readonly children?: readonly ZoneChildSpec[];
}

export interface ZoneLayout {
  readonly icon: { readonly name: string; readonly glyph: DiagramGlyphPaths };
  readonly box: { readonly x: number; readonly y: number; readonly width: number; readonly height: number };
  readonly collapsed: boolean;
  /**
   * Owner addendum 1: resolved depth surface (`surface1` at even depths,
   * top level first) and normalised depth. Present only when depth pins
   * are threaded (absent means `surface1` / `0`); hosts paint the matching
   * zone surface token on the frame and on the folded card.
   */
  readonly surface?: ZoneDepthSurface;
  readonly depth?: number;
  /** Collapsed: the card layout of the folded card (same geometry source). */
  readonly card?: CardLayout;
  /** Expanded: header + rule + footer geometry inside the frame. */
  readonly header?: {
    readonly iconBox?: { readonly x: number; readonly y: number; readonly size: number } | undefined;
    readonly headerTextX: number;
    readonly headerTextWidth: number;
    readonly kicker: readonly LaidOutLine[];
    readonly title: readonly LaidOutLine[];
    readonly headerBlockHeight: number;
    readonly subtitle: readonly LaidOutLine[];
    /**
     * Owner 02/12, complete wrapper boxes: the description under the title
     * block (and the subtitle), wrapped across `descriptionWidth` and never
     * shortened (empty when the zone carries none). Painted by every
     * renderer and reserved by the layout before the header rule.
     */
    readonly description: readonly LaidOutLine[];
    /** Description measure: the frame width minus the rule insets (`width − 26`). */
    readonly descriptionWidth: number;
    /** Subtitle measure in the unfolded frame. */
    readonly subtitleWidth: number;
    readonly subtitleBottom: number;
    readonly ruleY: number;
    readonly contentTop: number;
    readonly toggleBox?: { readonly x: number; readonly y: number; readonly size: number } | undefined;
    /** Footer lines, pinned at the frame bottom in the expanded state too
     *  (§6.1: folding never changes the footer). */
    readonly footer: readonly LaidOutLine[];
    /** Rule above the footer block (same insets as the header rule). */
    readonly footerRuleY?: number;
    readonly footerBottom: number;
  };
  readonly diagnostics: readonly ZoneDiagnostic[];
}

/**
 * Layout height of one child spec (review pass 3, item 9): a card child is
 * the frozen 460 × 200; a zone child is laid out through `layoutZone` —
 * recursively, so an auto-sized child contributes its own computed header +
 * children + footer height, and an explicit or collapsed child its own box.
 * A parent never assumes a 200 px child.
 */
function childLayoutHeight(child: ZoneChildSpec, measure: CardLineMeasure): number {
  if (child.kind === "card") return child.card === undefined ? CARD_GEOMETRY.height : layoutCard(child.card, measure).box.height;
  if (child.zone === undefined) return ZONE_GEOMETRY.collapsedHeight;
  return layoutZone(child.zone, measure, child.children ?? []).box.height;
}

/**
 * Lay out one zone. Collapsed, the zone IS the atomic card (§6.2): the
 * subtitle wraps at the frozen 396 px measure and centres in the card body
 * area (`bodyMode: "subtitle"`), the footer pins the rule, and the toggle
 * takes the top-right slot. Expanded, the frame carries the shared header
 * (icon 70 at the 16 px inset, text at x + 92), the subtitle under the
 * icon from the left inset, the header rule 4 px under the subtitle (or
 * the header block), and the content box 16 px under the rule.
 */
export function layoutZone(
  props: DiagramZoneProps,
  measure: CardLineMeasure,
  children: readonly ZoneChildSpec[] = [],
): ZoneLayout {
  const icon = props.icon ?? "cluster";
  const suppressed = icon === "none";
  const missing = !suppressed && props.iconGlyph === undefined && getDiagramGlyph(icon) === undefined;
  props = { ...props, autoSize: props.autoSize ?? true, icon: missing ? "unknown" : icon,
    iconGlyph: suppressed ? { face: "" } : props.iconGlyph ?? getDiagramGlyph(icon) ?? getDiagramGlyph("unknown")! };
  const g = { ...anatomyZoneGeometry(props.anatomy), ...(props.containerPadding === undefined ? {} : { contentInsetTop: props.containerPadding, contentInsetBottom: props.containerPadding, contentInsetInline: props.containerPadding }) };
  const x = props.x ?? 0;
  const y = props.y ?? 0;
  const diagnostics: ZoneDiagnostic[] = missing ? [{code:"card-icon-missing",slot:"icon",entityId:props.entityId,neededPx:1,allocatedPx:0}] : [];
  // Owner addendum 1: resolve the depth surface once; both states and the
  // folded card share it, so fold/unfold never repaints the layer. Without
  // depth pins the layout keeps its exact v1 shape (anatomy golden).
  const hasDepthPins = props.depth !== undefined || props.depthParityStart !== undefined;
  const depth = normalizeZoneDepth(props.depth);
  const surface = zoneDepthSurface(props.depth, props.depthParityStart);
  // Informational and opt-in: a leaf card (default card surface) on a
  // same-colour zone surface. Only explicit children compositions report
  // it — hosts lay children out flat, so host rendering never changes.
  if (props.reportSurfaceSame === true && surface === "surface1"
    && children.some((child) => child.kind === "card" && child.zone === undefined && child.card?.tone === undefined)) {
    diagnostics.push({ code: "zone-surface-same", slot: "surface", entityId: props.entityId, neededPx: 1, allocatedPx: 0 });
  }

  if (missing) {
    diagnostics.push({
      code: "zone-icon-unknown",
      slot: "icon",
      entityId: props.entityId,
      neededPx: 1,
      allocatedPx: 0,
    });
  }

  if (props.collapsed) {
    const card = layoutCard(zoneCollapsedCardProps(props), measure);
    for (const diagnostic of card.diagnostics) {
      diagnostics.push({
        code: diagnostic.code === "card-icon-missing" ? "card-icon-missing" : diagnostic.code === "card-icon-unknown" ? "zone-icon-unknown" : diagnostic.code === "card-grown" ? "zone-grown" : "zone-overflow",
        slot: diagnostic.slot,
        entityId: diagnostic.entityId,
        neededPx: diagnostic.neededPx,
        allocatedPx: diagnostic.allocatedPx,
        ...(diagnostic.text === undefined ? {} : { text: diagnostic.text }),
        ...(diagnostic.severity === undefined ? {} : { severity: diagnostic.severity }),
        ...(diagnostic.reason === undefined ? {} : { reason: diagnostic.reason }),
        ...(diagnostic.hiddenLength === undefined ? {} : { hiddenLength: diagnostic.hiddenLength }),
      });
    }
    return {
      icon: { name: props.icon!, glyph: props.iconGlyph! },
      box: { x, y, width: card.box.width, height: card.box.height },
      collapsed: true,
      ...(hasDepthPins ? { surface, depth } : {}),
      card,
      diagnostics,
    };
  }

  // Expanded frame.
  const width = props.width ?? g.collapsedWidth;
  const contentRight = x + width - g.contentInsetInline;
  // PR #441 L6c (design §2): on the phone the header title owns the whole band.
  // The wide anatomy spends 178 of a zone on the row it does not read: the icon
  // block (`headerInset + iconSize + iconTextGap` = 102) plus the frozen folded
  // reserve (`headerTextInset − 102` = 76), 65 % of a 272 px phone column — which
  // is what left « Coordination » (209 px at the phone title size) no band to
  // sit in and made the painter cut it. L6d retired the kicker line for the same
  // reason; the icon is retired from the phone header for the band. The zone
  // keeps its name, its toggle keeps its 32 px box in the corner, and the wide
  // anatomy is untouched.
  const narrowHeaderBand = props.narrowMobile === true;
  const hasIcon = !suppressed && props.icon !== undefined && props.iconGlyph !== undefined && !narrowHeaderBand;
  const headerTextX = hasIcon ? x + g.headerInset + g.iconSize + g.iconTextGap : x + g.headerInset;
  // Kit header rule: with the icon and the toggle room both present,
  // kicker/title wrap at `width − 178` (314 px at the PEOPLE width 492).
  // Without the icon the text starts at the 16 px inset; without the
  // toggle there is no inline-end reservation — the 178 applies only when
  // icon and toggle are both there.
  const rightHeaderReserve =
    narrowHeaderBand
      ? props.toggleLabel === undefined ? g.headerInset : g.toggleBoxSize + 2 * g.toggleInset
      : props.toggleLabel === undefined
        ? g.headerInset
        : g.headerTextInset - (g.headerInset + g.iconSize + g.iconTextGap);
  const headerTextWidth = Math.max(0, x + width - headerTextX - rightHeaderReserve);
  const align = resolveDiagramAlign(props.anatomy, props.align);
  const headerAnchor: "start" | "middle" = align === "center" ? "middle" : "start";
  const headerLineX = align === "center" ? headerTextX + headerTextWidth / 2 : headerTextX;

  const fitSlot = (text: string, role: "kicker" | "title" | "body" | "footer", width: number, budget: number, slot: string = role) =>
    props.completeText ? wrapCompleteSlot(text, role, width, measure)
      : truncateSlot(text, role, width, budget, measure, diagnostic => diagnostics.push({ ...diagnostic, code: "zone-overflow", slot, entityId: props.entityId }));

  // The subtitle box occupies exactly its shared line boxes.
  const subtitleLineHeight = lineBoxHeight(g.subtitle.size);
  // Owner 02/12 — complete wrapper boxes: the kicker and the title of an
  // unfolded zone are never shortened with `…`; they wrap and the header
  // block (hence the frame) grows to hold every line.
  // hf-narrow Fix-3 (P1-A): a complete (narrow) zone header breaks at word
  // boundaries only; the engine widens the phone column to its widest word,
  // so a word wider than the header is ellipsized as a last resort, never
  // broken mid-word. Wide headers keep the shared wrap.
  //
  // PR #441 L6c: on the phone narrow path (`narrowMobile`) the header never
  // ellipsises at all — it wraps at spaces and the band grows under it, and a
  // word wider than the band is reported (`zone-header-overflow`) for the
  // engine to widen the zone or refuse the pair. A phone reader never meets
  // « Coordina… » again.
  const narrowZoneHeader = narrowHeaderBand;
  const reportZoneHeader = (diagnostic: { neededPx: number; allocatedPx: number; text: string; severity: "info"; reason: "truncated"; hiddenLength: number }) =>
    diagnostics.push({ ...diagnostic, code: "zone-overflow", slot: "title", entityId: props.entityId });
  const headerWrap = (text: string, role: "kicker" | "title", width: number): readonly string[] =>
    props.completeText
      ? (narrowZoneHeader ? narrowHeaderLines(text, role, width, measure, reportZoneHeader) : wrapAtWords(text, role, width, measure))
      : wrapSlot(text, role, width, measure);
  const kickerTexts = props.kicker === undefined ? [] : headerWrap(props.kicker, "kicker", headerTextWidth);
  const titleTexts = headerWrap(props.title, "title", headerTextWidth);
  // Optional slots (review pass 2, item 10): the same shared derivation as
  // the card — the 70 px icon floor applies only with the icon, and the
  // text band is centred in the block exactly like the Svelte header row
  // (align-items: center), so both renderers place it identically. Pass 3:
  // the kicker/title line heights come from the same derivation too.
  const headerGeo = headerSlotGeometry({
    hasIcon,
    kickerLines: kickerTexts.length,
    titleLines: titleTexts.length,
    iconSize: g.iconSize,
  });
  const kickerHeight = headerGeo.kickerHeight;
  const titleHeight = headerGeo.titleHeight;
  const headerBlockHeight = headerGeo.blockHeight;
  const headerTop = y + g.headerInset;
  const textTop = headerTop + headerGeo.textTopOffset;

  const iconBox = hasIcon
    ? { x: x + g.headerInset, y: headerTop + headerGeo.iconTopOffset, size: g.iconSize }
    : undefined;

  const kicker: LaidOutLine[] = kickerTexts.map((text, index) => ({
    text,
    x: headerLineX,
    baseline: baselineOf(textTop + index * kickerHeight, g.kicker.size),
    size: g.kicker.size,
    weight: g.kicker.weight,
    secondary: true,
    anchor: headerAnchor,
  }));
  // Pass 3, item 10: title placement follows the MEASURED kicker-line
  // presence — an empty or whitespace-only kicker measures zero lines and
  // reserves no line, exactly like the shared header derivation above.
  const titleTop = textTop + kickerTexts.length * kickerHeight;
  const title: LaidOutLine[] = titleTexts.map((text, index) => ({
    text,
    x: headerLineX,
    baseline: baselineOf(titleTop + index * titleHeight, g.title.size),
    size: g.title.size,
    weight: g.title.weight,
    secondary: false,
    anchor: headerAnchor,
  }));

  const subtitleX = x + g.headerInset;
  const descriptionWidth = Math.max(0, width - g.ruleInsetStart - g.ruleInsetEnd);
  const legacySubtitleWidth = Math.min(descriptionWidth, g.collapsedWidth - g.ruleInsetStart - g.ruleInsetEnd);
  const subtitleText = props.subtitle ?? "";
  const legacySubtitleLines = wrapSlot(subtitleText, "body", legacySubtitleWidth, measure);
  // Keep the geometry of existing subtitles that already fit. A subtitle
  // used as the description can claim the full width when it needs it.
  const subtitleWidth = props.description === undefined && legacySubtitleLines.length > g.allocatedLines.subtitle
    ? descriptionWidth : legacySubtitleWidth;
  const subtitleAnchor: "start" | "middle" = align === "center" ? "middle" : "start";
  const subtitleLineX = align === "center" ? subtitleX + subtitleWidth / 2 : subtitleX;
  const subtitleTexts = subtitleWidth === legacySubtitleWidth ? legacySubtitleLines
    : wrapSlot(subtitleText, "body", subtitleWidth, measure);
  const subtitleTop = headerTop + headerBlockHeight + g.subtitleGap;
  const subtitle: LaidOutLine[] = subtitleTexts.map((text, index) => ({
    text,
    x: subtitleLineX,
    baseline: baselineOf(subtitleTop + index * subtitleLineHeight, g.subtitle.size),
    size: g.subtitle.size,
    weight: g.subtitle.weight,
    secondary: false,
    anchor: subtitleAnchor,
  }));
  // A legacy subtitle keeps its original band when the wider measure can
  // display the complete text in fewer lines.
  const subtitleLines = Math.max(subtitleTexts.length, Math.min(legacySubtitleLines.length, g.allocatedLines.subtitle));
  const subtitleBottom =
    subtitleTop + subtitleLines * subtitleLineHeight;

  // Owner 02/12 — complete wrapper boxes (DS-DEFECTS D1/D2): the description
  // sits under the subtitle (or directly under the header block), from the
  // same 16 px inset, on the body role (24 px). It is measured across the
  // REAL frame width (`width − 26`, the header-rule insets) — not the frozen
  // 460 subtitle cap — and it is never shortened: every line is kept and
  // the header rule moves down under the last one.
  const descriptionLineX = align === "center" ? subtitleX + descriptionWidth / 2 : subtitleX;
  const descriptionTexts = props.description === undefined
    ? []
    : wrapSlot(props.description, "body", descriptionWidth, measure);
  const descriptionTop = subtitleTexts.length === 0
    ? headerTop + headerBlockHeight + g.subtitleGap
    : subtitleBottom + g.subtitleGap;
  const description: LaidOutLine[] = descriptionTexts.map((text, index) => ({
    text,
    x: descriptionLineX,
    baseline: baselineOf(descriptionTop + index * subtitleLineHeight, g.subtitle.size),
    size: g.subtitle.size,
    weight: g.subtitle.weight,
    secondary: false,
    anchor: subtitleAnchor,
  }));
  const descriptionBottom =
    descriptionTexts.length === 0
      ? descriptionTop
      : descriptionTop + descriptionTexts.length * subtitleLineHeight;

  // Header rule 4 px under the last header line — description, else
  // subtitle, else the header block (§6.2, §6.4 headerRuleGap).
  const ruleY =
    descriptionTexts.length > 0
      ? descriptionBottom + g.headerRuleGap
      : subtitleTexts.length > 0
        ? subtitleBottom + g.headerRuleGap
        : headerTop + headerBlockHeight + g.headerRuleGap;
  const contentTop = ruleY + g.contentInsetTop;

  // Footer, expanded state too (§6.1: folding never changes the footer):
  // wrapped as measured, pinned bottom-up at the frame bottom like the
  // card, with its own rule ruleMargin above the footer block. Measured
  // before the default height so an auto-sized frame reserves the footer.
  // Owner 03/12: the unfolded footer follows the same two-line wrapping as
  // the card and the folded frame; only an explicitly marked historical
  // caption keeps the frozen one-line allocation and truncates.
  const footerHeight = lineBoxHeight(g.footer.size);
  const footerX = x + g.contentInsetInline;
  const footerWidth = x + width - g.contentInsetInline - footerX;
  const footerMeasured =
    props.footer === undefined ? undefined : measure(props.footer, "footer", footerWidth, g.allocatedLines.footer);
  const footerTexts = props.footer === undefined ? []
    : props.legacyFooterCaption === true
      ? fitSlot(props.footer, "footer", footerWidth, g.allocatedLines.footer)
      : wrapCardFooter(props.footer, footerWidth, measure);
  const footerBlockHeight = footerTexts.length * footerHeight;

  // Frame height (review pass 2, item 9; pass 3, item 9): the supplied box,
  // or — when the host lets the zone size itself — the full vertical
  // requirement: header + rule (contentTop) or children, whichever is
  // lower, plus the bottom content inset and the footer reserve (footer
  // block + rule + both rule gaps + bottom inset). Children contribute
  // their own recursively computed layout height (never an assumed 200 px),
  // so a nested auto-sized child is fully inside the frame. The old
  // formula ignored the header, so a tall header silently overflowed an
  // auto-sized 200 px frame.
  const childrenBottom = children.reduce(
    (bottom, child) => Math.max(bottom, child.y + childLayoutHeight(child, measure)),
    y,
  );
  const footerReserve =
    footerTexts.length === 0
      ? 0
      : footerBlockHeight + g.ruleHeight + 2 * g.ruleMargin + g.footerBottomInset;
  const requiredHeight = Math.max(childrenBottom, contentTop) + g.contentInsetBottom - y + footerReserve;
  const height = props.autoSize ? Math.max(props.height ?? g.collapsedHeight, requiredHeight)
    : props.height ?? Math.max(g.collapsedHeight, requiredHeight);
  // An explicitly undersized frame reports a hard-cap diagnostic.
  // Renderers retain all content (owner A11).
  if (!props.autoSize && props.height !== undefined && requiredHeight > props.height) {
    diagnostics.push({
      code: "zone-overflow",
      slot: "frame",
      entityId: props.entityId,
      neededPx: requiredHeight,
      allocatedPx: props.height,
      text: props.title,
    });
  }

  // Toggle slot: the frozen SVG places every expanded-zone toggle at
  // y + 10 (the header band itself starts at y + 16).
  const toggleBox =
    props.toggleLabel === undefined
      ? undefined
      : { x: x + width - g.toggleInset - g.toggleBoxSize, y: y + g.toggleInset, size: g.toggleBoxSize };

  const footerBottom = y + height - g.borderWidth - g.footerBottomInset;
  let footer: LaidOutLine[] = [];
  let footerRuleY: number | undefined;
  if (footerMeasured !== undefined) {
    const footerAnchor: "start" | "middle" = align === "center" ? "middle" : "start";
    const footerLineX = footerAnchor === "middle" ? footerX + footerWidth / 2 : footerX;
    footer = footerTexts.map((text, index) => ({
      text,
      x: footerLineX,
      baseline: baselineOf(footerBottom - footerBlockHeight + index * footerHeight, g.footer.size),
      size: g.footer.size,
      weight: g.footer.weight,
      secondary: false,
      anchor: footerAnchor,
    }));
    footerRuleY = footerBottom - footerBlockHeight - g.ruleHeight - g.ruleMargin;
  }

  return {
    icon: { name: props.icon!, glyph: props.iconGlyph! },
    box: { x, y, width, height },
    collapsed: false,
    ...(hasDepthPins ? { surface, depth } : {}),
    header: {
      ...(iconBox === undefined ? {} : { iconBox }),
      headerTextX,
      headerTextWidth,
      kicker,
      title,
      headerBlockHeight,
      subtitle,
      description,
      descriptionWidth,
      subtitleWidth,
      subtitleBottom,
      ruleY,
      contentTop,
      ...(toggleBox === undefined ? {} : { toggleBox }),
      footer,
      ...(footerRuleY === undefined ? {} : { footerRuleY }),
      footerBottom,
    },
    diagnostics,
  };
}

/** Presentation-shaped zone input (structural subset of `EntityPresentation`). */
export interface ZonePresentationInput extends LegacyFooterCaption {
  readonly form: "card" | "container" | "legend" | "legend-key";
  readonly text: {
    readonly title?: string;
    readonly kicker?: string;
    readonly subtitle?: string;
    /**
     * Owner 02/12 (DS-DEFECTS D1): a container reads its description from
     * the same slots a card paints as its body — `body`, then `detail`.
     */
    readonly body?: string;
    readonly detail?: string;
    readonly footer?: string;
  };
  readonly icon?: string;
  readonly categoryRef?: string;
  /** Neutral status prop: drawn as a dashed border, independent of tint. */
  readonly proposed?: boolean;
  /**
   * Pinned zone anatomy (`diagram-anatomy/v1 | v2`). Absent means `"v1"`.
   */
  readonly anatomy?: DiagramAnatomy;
  /**
   * Additive alignment pin (DE-1 step 2, `AnatomyPinned` pattern):
   * `"center"` centres title and body on both axes. Absent means `"left"`.
   */
  readonly align?: "left" | "center";
  /**
   * Additive depth pins (owner addendum 1, `AnatomyPinned` pattern):
   * nesting depth (`0` top) and selectable start parity. Absent means
   * `0` / `0`; the scene stamps depth from the view groups.
   */
  readonly depth?: number;
  readonly depthParityStart?: 0 | 1;
}

/**
 * Additive depth pins (owner addendum 1), same carrying pattern as
 * `AnatomyPinned`: structural, never persisted in the governed fragment.
 * The scene stamps `depth` from the view groups; `depthParityStart`
 * selects which parity the top level takes.
 */
export interface DepthPinned {
  readonly depth?: number;
  readonly depthParityStart?: 0 | 1;
}

export type ZoneResolveResult =
  | { readonly kind: "zone"; readonly props: DiagramZoneProps }
  | { readonly kind: "label" };

export interface ProjectZoneOptions {
  readonly containerPadding?: number;
  /**
   * Fallback anatomy when the presentation pins none. Absent means `"v1"`;
   * scene entry points for new views pass `"v2"`.
   */
  readonly anatomy?: DiagramAnatomy;
  readonly entityId: string;
  readonly collapsed: boolean;
  readonly toggleLabel?: string;
  readonly align?: "left" | "center";
  /**
   * Fallback depth pins when the presentation pins none. Absent means
   * `0` / `0`; the scene stamps them from the view groups.
   */
  readonly depth?: number;
  readonly depthParityStart?: 0 | 1;
  readonly x?: number;
  readonly y?: number;
  readonly width?: number;
  readonly height?: number;
  readonly resolveGlyph?: (name: string) => DiagramGlyphPaths | undefined;
  /**
   * hf-narrow L6d (design §1 budget, §2 anatomy): paint the zone with the phone
   * anatomy — the header drops its kicker line and the box shrinks by it — while
   * the kicker text stays on the frame (`kickerTitle`). The layout measures the
   * same flag (`measureSceneBox`), so the box measured is the box drawn.
   */
  readonly narrowMobile?: boolean;
}

/**
 * Shared `EntityPresentation` → zone props projection (§4.2/§6.1): container
 * and legend forms resolve to a zone; a missing entry or no title resolves
 * to `{ kind: "label" }` (L-R12).
 */
export function projectZoneProps(
  presentation: ZonePresentationInput | undefined,
  opts: ProjectZoneOptions,
): ZoneResolveResult {
  if (
    presentation === undefined ||
    (presentation.form !== "container" && presentation.form !== "legend")
  ) {
    return { kind: "label" };
  }
  const title = presentation.text.title ?? "";
  if (title === "") return { kind: "label" };
  const icon = presentation.icon ?? "cluster";
  const description = zoneDescriptionOf(presentation.text);
  /**
   * hf-narrow L6d (design §1, §2): the phone narrow path retires the zone
   * kicker line. The 22 px kicker is the smallest text a container paints, so
   * it alone decided the design scale (`10 / 22 ≈ 0.4545`, a 787 world px
   * column at 360) and no two-up row could clear it; with the 24 px body as the
   * smallest text the design's own §1 budget applies (`10 / 24 ≈ 0.4167`, 859
   * world px). The text is not lost: it travels as `kickerTitle`, which the
   * frame paints in its accessible name and tooltip.
   */
  const retiredKicker = opts.narrowMobile === true && presentation.text.kicker !== undefined
    && presentation.text.kicker !== ""
    ? presentation.text.kicker
    : undefined;
  const kickerSlot: { readonly kicker?: string; readonly kickerTitle?: string } =
    presentation.text.kicker === undefined || presentation.text.kicker === ""
      ? {}
      : retiredKicker === undefined
        ? { kicker: presentation.text.kicker }
        : { kickerTitle: retiredKicker };
  return {
    kind: "zone",
    props: {
      entityId: opts.entityId,
      ...(opts.containerPadding === undefined ? {} : { containerPadding: opts.containerPadding }),
      ...kickerSlot,
      title,
      ...(presentation.text.subtitle === undefined || presentation.text.subtitle === ""
        ? {}
        : { subtitle: presentation.text.subtitle }),
      ...(description === undefined ? {} : { description }),
      ...(presentation.text.footer === undefined || presentation.text.footer === ""
        ? {}
        : { footer: presentation.text.footer, ...(presentation.legacyFooterCaption === true ? { legacyFooterCaption: true } : {}) }),
      ...(icon === undefined ? {} : { icon }),
      ...(icon === undefined || opts.resolveGlyph === undefined
        ? {}
        : (() => {
            const glyph = opts.resolveGlyph(icon);
            return glyph === undefined ? {} : { iconGlyph: glyph };
          })()),
      ...(presentation.categoryRef === undefined ? {} : { tone: presentation.categoryRef }),
      ...(presentation.proposed === undefined ? {} : { proposed: presentation.proposed }),
      ...(() => {
        const anatomy = presentation.anatomy ?? opts.anatomy;
        return anatomy === undefined ? {} : { anatomy };
      })(),
      collapsed: opts.collapsed,
      ...(opts.toggleLabel === undefined ? {} : { toggleLabel: opts.toggleLabel }),
      ...(() => {
        const align = presentation.align ?? opts.align;
        return align === undefined ? {} : { align };
      })(),
      ...(() => {
        const depth = presentation.depth ?? opts.depth;
        return depth === undefined ? {} : { depth };
      })(),
      ...(() => {
        const start = presentation.depthParityStart ?? opts.depthParityStart;
        return start === undefined ? {} : { depthParityStart: start };
      })(),
      ...(opts.x === undefined ? {} : { x: opts.x }),
      ...(opts.y === undefined ? {} : { y: opts.y }),
      ...(opts.width === undefined ? {} : opts.collapsed ? { foldedWidth: opts.width } : { width: opts.width }),
      ...(opts.height === undefined ? {} : { height: opts.height }),
      ...(opts.narrowMobile === true ? { narrowMobile: true } : {}),
    },
  };
}
