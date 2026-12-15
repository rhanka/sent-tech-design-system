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

/** Display scale at readout 100 % (Z-5): a 460 × 200 card renders at ≈ 285 × 124 CSS px. */
export const DEFAULT_MAX_DISPLAY_SCALE = 0.62;
/**
 * Hard display floor: fit scales down to it, then the viewport scrolls.
 * R7 owner decision (21/11): default to fitting the whole figure down to 30 %.
 */
export const DEFAULT_MIN_READABLE_SCALE = 0.30;
/** World font size of an edge label, px (token `diagramScene.edgeLabelSize` / `edgeLabelFontSize`). */
export const DEFAULT_EDGE_LABEL_SIZE = 18;
/** Alias of `DEFAULT_EDGE_LABEL_SIZE` (token `diagramScene.edgeLabelFontSize`). */
export const DEFAULT_EDGE_LABEL_FONT_SIZE = DEFAULT_EDGE_LABEL_SIZE;
/** World line box of an edge label, px (token `diagramScene.edgeLabelLineHeight`). */
export const DEFAULT_EDGE_LABEL_LINE_HEIGHT = 22;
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
 * Extra reserve a re-attached phone plaque keeps, CSS px (PR #441 L6f). The
 * first paint measures the host DOM plaque, whose box rounds a hair wider than
 * the slot the scene model reserved; a plaque slid off a rerouted connector
 * would otherwise land within a hundredth of a pixel of the next run.
 */
export const PORTRAIT_LABEL_PAINT_SLACK_CSS_PX = 0.25;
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
  return Math.max(DEFAULT_MIN_READABLE_SCALE, Math.min(minReadableScale, maxDisplayScale));
}

export function cameraFit(input: CameraFitInput): CameraFit {
  const maxZoom = Math.max(DEFAULT_MIN_READABLE_SCALE, input.maxDisplayScale ?? DEFAULT_MAX_DISPLAY_SCALE);
  const readableFloor = resolveMinReadableScale(input.minReadableScale, maxZoom);
  const hasExplicitHeight = input.viewHeight !== undefined && Number.isFinite(input.viewHeight) && input.viewHeight >= 0;
  const frame = hasExplicitHeight
    ? { width: input.viewWidth, height: input.viewHeight! }
    : fitBox(input.viewWidth, input.windowHeight, input.fitToWindow ?? false, input.portrait ? NARROW_FIT_ASPECT : FIT_ASPECT);
  // Hosts add the scrollbar back to the outer height; fit and placement use
  // only the drawable area, keeping the combined height inside the fit box.
  const box = { width: frame.width, height: Math.max(0, frame.height - (input.scrollbarHeight ?? 0)) };
  const bounds = input.bounds;
  if (bounds === undefined || !(bounds.width > 0) || !(bounds.height > 0)) {
    // Empty scene: readout 100 %.
    return { fitWidth: box.width, fitHeight: box.height, zoomFit: maxZoom, zoom: maxZoom, minZoom: maxZoom, maxZoom, pans: false };
  }
  const widthFit = Math.min(Math.max(0, box.width - 2 * FIT_PAINT_INSET) / bounds.width, maxZoom);
  const zoomFit = Math.min(widthFit, Math.max(0, box.height - 2 * FIT_PAINT_INSET) / bounds.height);
  /*
   * hf-narrow L6e: on a phone the column is the reader's frame, and the opt-in
   * window fit (`fitToWindow`, DE-2 ask 9 — the website's own figure preset)
   * must not turn that fit into a *height* fit. It used to: a 3 100-world-px
   * portrait column was contained in `calc(100vh - 24px)`, which painted it at
   * zoom 0.264 and dropped every string of the scene to 6.3 px, below both the
   * 10 px floor and the 0.30 zoom floor the L6a gate forbids. A portrait frame
   * fits the width and scrolls the height (design §4), whichever window-fit mode
   * the host asked for; wide frames keep the contain behaviour unchanged.
   */
  const portraitColumn = input.portrait === true && input.unconstrained !== true;
  const fitScale = portraitColumn ? widthFit : zoomFit;
  // The applied zoom is quantised here, once, and downward: every consumer
  // (transform, camera state, painted-bounds read) gets this single value,
  // and the fit height below is the one of the drawing at that same zoom.
  const applied = input.zoomQuantum === undefined || fitScale >= maxZoom ? fitScale : floorToQuantum(fitScale, input.zoomQuantum);
  // In unconstrained (« Tout voir ») or opt-in window-fit mode, drop the
  // readability floor so the whole scene fits without scrolling; keep a
  // strictly positive scale even if an extreme scene lands below one quantum
  // step. Default framing keeps the readability floor and scrolls oversized scenes.
  // A portrait column keeps the floor: it is the readers' frame, not a preview.
  const containedFit = input.unconstrained === true || (input.fitToWindow === true && !portraitColumn);
  const zoom = containedFit
    ? (applied > 0 ? applied : zoomFit > 0 ? zoomFit : readableFloor)
    : Math.max(readableFloor, applied);
  /*
   * Design §4 (hf-narrow r7 L5): the portrait frame is the reader's frame, not
   * the drawing's — `frameHeight = min(availableHeight, frameWidth · 16/9)`.
   * A drawing taller than it scrolls; a drawing shorter than it sits at the top
   * of the frame (`scenePlacement` anchors it there) and never shrinks the frame
   * to its own ink, which is what used to leave a short phone scene with a
   * postage-stamp viewport. « Tout voir » keeps its own distinct behaviour
   * (design §4): it must contain the whole drawing, so its frame is the
   * drawing's — and so does the window fit, on the wide frames it was written
   * for.
   */
  const readerFrame = portraitColumn;
  const fitHeight = hasExplicitHeight || readerFrame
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
