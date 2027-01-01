import { isNarrowLayoutWidth } from "./layout/types.js";
import { DEFAULT_EDGE_LABEL_FONT_SIZE, DEFAULT_MAX_DISPLAY_SCALE } from "./displayScale.js";
export { DEFAULT_EDGE_LABEL_SIZE, DEFAULT_EDGE_LABEL_FONT_SIZE, DEFAULT_EDGE_LABEL_LINE_HEIGHT, cardDisplayScale, DEFAULT_MAX_DISPLAY_SCALE, themedDisplayScale } from "./displayScale.js";

/**
 * DC-2a camera contract, the pure half (SPEC_EVOL_DC2A §5): maximum display
 * scale, fit on both axes against a 16:9 fit box, clamp and
 * readout. No DOM and no camera UI live here: a scene host passes its measured
 * figure width and window height in, and applies the returned zoom as a
 * transform. Zoom never changes geometry (Z-6).
 *
 * The numbers mirror the DS tokens `diagramScene.maxDisplayScale` and
 * `diagramScene.minReadableScale`; a host resolves the tokens and passes them.
 */

/**
 * Hard display floor: fit scales down to it, then the viewport scrolls.
 * R7 owner decision (21/11): default to fitting the whole figure down to 30 %.
 */
export const DEFAULT_MIN_READABLE_SCALE = 0.30;
/**
 * Phone reading floor for the architecture reader (DS-1 compact phone layout):
 * the camera never scales an architecture drawing below 45 % on a phone, and
 * the layout budgets its narrow shelves at the same floor so the packed
 * geometry matches the scale the camera actually paints.
 */
export const PHONE_READING_FLOOR = 0.45;
/** Dedicated resting connector stroke width, CSS px (token `diagramScene.linkStrokeWidth`, DE-2 / DE3-L2a). */
export const DEFAULT_LINK_STROKE_WIDTH = 3.5;
/** Related flow connector stroke width, CSS px (token `diagramScene.linkRelatedStrokeWidth`, DE-2 / DE3-L2a). */
export const DEFAULT_LINK_RELATED_STROKE_WIDTH = 3.5;
/** Primary flow connector stroke width, CSS px (token `diagramScene.linkPrimaryStrokeWidth`, DE-2). */
export const DEFAULT_LINK_PRIMARY_STROKE_WIDTH = 3.5;
/** Emphasized connector stroke width, CSS px (token `diagramScene.linkEmphasisStrokeWidth`, D-DE3-1 `5 px`). */
export const DEFAULT_LINK_EMPHASIS_STROKE_WIDTH = 5;
/** Original DC-2a edge-label readability reference, CSS px. */
export const MIN_EDGE_LABEL_CSS_PX = 8;
/**
 * ERD role-label readability floor, CSS px. Owner report of 02/12: role labels
 * of 9–12 units painted at 8.2–9.6 px once a 1200 px viewport fit the scene.
 */
export const MIN_ERD_EDGE_LABEL_CSS_PX = 12;
/** Share of the window height a figure may take (§5.1 fit box). */
export const FIT_WINDOW_HEIGHT_SHARE = 0.85;
/** Vertical viewport margin used by opt-in fit-to-window host framing (`calc(100vh - 24px)`, DE-2 ask 9). */
export const FIT_WINDOW_MARGIN_PX = 24;
/** Fit box aspect (§5.1): 16:9. */
export const FIT_ASPECT = 16 / 9;
/** Portrait fit box for the two-card layout. */
export const NARROW_FIT_ASPECT = 9 / 16;

export interface CameraFitInput {
  /** Scene bounds (DEC-5: nodes, edges, ports and label boxes). Absent or empty: nothing to frame. */
  readonly bounds?: { readonly width: number; readonly height: number };
  /** Figure content width, CSS px. */
  readonly viewWidth: number;
  /** Frame portrait cards by width and scroll taller scenes vertically. */
  readonly portrait?: boolean;
  /** Preserve the architecture reading scale even inside a bounded phone window. */
  readonly architecture?: boolean;
  /** Use the 9:16 portrait fit box aspect without forcing widthFit zoom (e.g. ERD phone stack). */
  readonly narrowFrame?: boolean;
  /** `window.innerHeight`, CSS px. */
  readonly windowHeight: number;
  /**
   * Optional explicit fit-box height, CSS px (used in fullscreen so the scene
   * uses the full available viewport height rather than the inline 16:9 box).
   */
  readonly viewHeight?: number;
  /** Measured horizontal scrollbar thickness (`offsetHeight - clientHeight`), CSS px. */
  readonly scrollbarHeight?: number;
  readonly maxDisplayScale?: number;
  /** Optional higher readability floor; never lowers the absolute 0.30 floor. */
  readonly minReadableScale?: number;
  /**
   * When true, drops the 0.30 readability floor so the whole scene fits inside
   * the visible frame with `pans: false` and no scrolling (« Tout voir » mode).
   */
  readonly unconstrained?: boolean;
  /**
   * When true (DS-1 Portrait 9:16 zoom-out mode), drops the reading floor so
   * the drawing scales down to fit the entire frame width with zero horizontal
   * overflow — cards keep their exact wide box and aspect ratio.
   */
  readonly fitFullWidth?: boolean;
  /** Fit the drawing by width and derive the inline frame height at that zoom. */
  readonly fitDrawingHeight?: boolean;
  /**
   * Grid the applied fit zoom lands on, scale units. The fit is floored to
   * it, never rounded: an applied zoom above `zoomFit` would paint past the
   * fit box. The display cap and the readability floor are token values and
   * stay exact. Absent: the applied zoom is the exact fit.
   */
  readonly zoomQuantum?: number;
  /**
   * Opt-in host fit-to-window mode (DE-2 ask 9): frames against
   * `max-height: calc(100vh - 24px)` and `max-width: 100%`, centred.
   * Defaults to `false`, preserving the §5.1 / Z-3 / AC-23 fit box.
   */
  readonly fitToWindow?: boolean;
}

export interface CameraFit {
  /** The usable §5.1 fit box, excluding scrollbars, CSS px. */
  readonly fitWidth: number;
  readonly fitHeight: number;
  /** Zoom framing the whole drawing on both axes, never above the maximum display scale. */
  readonly zoomFit: number;
  /** Zoom a fit or reset applies, quantised and bounded by the readable scale. Portrait fits by width. */
  readonly zoom: number;
  /** Interactive range: zoom-out stops at the readable fit, zoom-in at the display cap. */
  readonly minZoom: number;
  readonly maxZoom: number;
  /** True when the applied zoom shows only part of the drawing: the host pans. */
  readonly pans: boolean;
}

/** Screen-space inset for non-scaling strokes and CSS layout rounding. */
export const FIT_PAINT_INSET = 1;

/** Largest multiple of `quantum` that is not above `value`. A quantum that
 * is not a finite positive number defines no grid: the value is returned. */
export function floorToQuantum(value: number, quantum: number): number {
  if (!(quantum > 0) || !Number.isFinite(quantum) || !Number.isFinite(value)) return value;
  const perUnit = 1 / quantum;
  let steps = Math.floor(value * perUnit);
  // The product is rounded: it can land one ulp on either side of an exact
  // multiple (0.501 × 1000 = 500.99999999999994). Settle on the largest
  // step that is not above the value, so the result never exceeds it.
  if (steps / perUnit > value) steps -= 1;
  else if ((steps + 1) / perUnit <= value) steps += 1;
  return steps / perUnit;
}

/**
 * §5.1 default fit box: `fitW = viewW`, `fitH = min(viewW × 9/16, 0.85 × windowH)`.
 * When `fitToWindow` is `true` (DE-2 ask 9), uses `windowH - 24` (`calc(100vh - 24px)`).
 */
export function fitBox(
  viewWidth: number,
  windowHeight: number,
  fitToWindow: boolean = false,
  aspect: number = FIT_ASPECT,
): { readonly width: number; readonly height: number } {
  if (fitToWindow) {
    return {
      width: viewWidth,
      height: Number.isFinite(windowHeight) ? Math.max(0, windowHeight - FIT_WINDOW_MARGIN_PX) : viewWidth / aspect,
    };
  }
  return { width: viewWidth, height: Math.min(viewWidth / aspect, FIT_WINDOW_HEIGHT_SHARE * windowHeight) };
}

/** Resolve the readability floor shared by the viewport and portrait packing. */
export function resolveMinReadableScale(
  minReadableScale = DEFAULT_MIN_READABLE_SCALE,
  maxDisplayScale = DEFAULT_MAX_DISPLAY_SCALE,
): number {
  return Math.min(maxDisplayScale, Math.max(DEFAULT_MIN_READABLE_SCALE, minReadableScale));
}

export function cameraFit(input: CameraFitInput): CameraFit {
  const maxZoom = input.maxDisplayScale && input.maxDisplayScale > 0 && Number.isFinite(input.maxDisplayScale)
    ? input.maxDisplayScale : DEFAULT_MAX_DISPLAY_SCALE;
  // A wide authored composition can be viewed on a phone. Preserve the
  // authored aspect for fit and overview while enforcing the phone floor.
  const phone = !input.fitFullWidth && input.architecture && (input.portrait || isNarrowLayoutWidth(input.viewWidth));
  const readableFloor = input.fitFullWidth
    ? 0.01
    : resolveMinReadableScale(phone ? Math.max(PHONE_READING_FLOOR, input.minReadableScale ?? 0) : input.minReadableScale, maxZoom);
  const hasExplicitHeight = input.viewHeight !== undefined && Number.isFinite(input.viewHeight) && input.viewHeight >= 0;
  const frame = hasExplicitHeight
    ? { width: input.viewWidth, height: input.viewHeight! }
    : fitBox(input.viewWidth, input.windowHeight, input.fitToWindow ?? false, input.portrait || input.narrowFrame ? NARROW_FIT_ASPECT : FIT_ASPECT);
  // Hosts add the scrollbar back to the outer height; fit and placement use
  // only the drawable area, keeping the combined height inside the fit box.
  const box = { width: frame.width, height: Math.max(0, frame.height - (input.scrollbarHeight ?? 0)) };
  const bounds = input.bounds;
  if (bounds === undefined || !(bounds.width > 0) || !(bounds.height > 0)) {
    // Empty scene: readout 100 %.
    return { fitWidth: box.width, fitHeight: box.height, zoomFit: maxZoom, zoom: maxZoom, minZoom: maxZoom, maxZoom, pans: false };
  }
  const widthFit = Math.min(Math.max(0, box.width - 2 * FIT_PAINT_INSET) / bounds.width, maxZoom);
  if (input.fitDrawingHeight && widthFit > 0) {
    const zoom = input.zoomQuantum === undefined || widthFit >= maxZoom
      ? widthFit : floorToQuantum(widthFit, input.zoomQuantum) || widthFit;
    const fitHeight = Math.ceil((bounds.height * zoom + 2 * FIT_PAINT_INSET) * 64) / 64;
    return { fitWidth: box.width, fitHeight, zoomFit: widthFit, zoom, minZoom: zoom, maxZoom, pans: false };
  }
  const zoomFit = Math.min(widthFit, Math.max(0, box.height - 2 * FIT_PAINT_INSET) / bounds.height);
  const fitScale = input.portrait && !input.unconstrained && (phone || !input.fitToWindow) ? widthFit : zoomFit;
  // The applied zoom is quantised here, once, and downward: every consumer
  // (transform, camera state, painted-bounds read) gets this single value,
  // and the fit height below is the one of the drawing at that same zoom.
  const applied = input.zoomQuantum === undefined || fitScale >= maxZoom ? fitScale : floorToQuantum(fitScale, input.zoomQuantum);
  // In unconstrained (« Tout voir ») or opt-in window-fit mode, drop the
  // readability floor so the whole scene fits without scrolling; keep a
  // strictly positive scale even if an extreme scene lands below one quantum
  // step. Default framing keeps the readability floor and scrolls oversized scenes.
  const zoom = input.unconstrained === true || input.fitFullWidth === true || (input.fitToWindow === true && !phone)
    ? (applied > 0 ? applied : zoomFit > 0 ? zoomFit : readableFloor)
    : Math.max(readableFloor, applied);
  const fitHeight = hasExplicitHeight
    ? box.height
    : Math.min(box.height, Math.ceil((bounds.height * zoom + 2 * FIT_PAINT_INSET) * 64) / 64);
  return { fitWidth: box.width, fitHeight, zoomFit, zoom, minZoom: zoom, maxZoom, pans: zoom > zoomFit };
}

/** Z-1/Z-7: any requested zoom lands inside `[minZoom, maxZoom]` of the current fit. */
export function clampZoom(zoom: number, fit: Pick<CameraFit, "minZoom" | "maxZoom">): number {
  return Math.min(fit.maxZoom, Math.max(fit.minZoom, zoom));
}

/** §5.3: rendered edge-label font size at a zoom, CSS px. */
export function edgeLabelCssPx(zoom: number, fontSize: number = DEFAULT_EDGE_LABEL_FONT_SIZE): number {
  return fontSize * zoom;
}

/** Z-5: percentage readout, 100 % = the maximum display scale. */
export function zoomReadout(zoom: number, maxDisplayScale: number = DEFAULT_MAX_DISPLAY_SCALE): number {
  return Math.round((zoom / maxDisplayScale) * 100);
}
