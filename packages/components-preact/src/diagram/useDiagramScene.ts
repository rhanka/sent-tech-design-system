import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "preact/hooks";
import {
  sceneMaxDisplayScale,
  ARCHIMATE_MIN_READABLE_SCALE,
  architectureLinks,
  clampZoom,
  createLayoutCache,
  DEFAULT_MIN_READABLE_SCALE,
  FIT_ASPECT,
  isArchimateDocument,
  isNarrowLayoutWidth,
  isR7ConnectorPresentation,
  NARROW_FIT_ASPECT,
  resolveMinReadableScale,
  zoomReadout,
  type LayoutHints,
  type Rect,
} from "@sentropic/diagram-canvas";
import {
  cardLineMeasurer,
  cardMeasureFromLines,
  defaultCardMeasure,
  sceneCardMeasure,
} from "@sentropic/diagram-canvas/diagramCardModel";
import { getDiagramGlyph } from "@sentropic/diagram-canvas/diagram-icons";
import {
  collapsedOccurrencesOf,
  DEFAULT_EDGE_CORNER_RADIUS,
  DEFAULT_EDGE_LABEL_SIZE,
  resolveSceneLabels,
  resolveSceneLocale,
  sceneLabelOptions,
  DEFAULT_SCENE_TARGET_WIDTH,
  displayedRects,
  foldTransitionMs,
  parseCssLengthPx,
  parseEasing,
  parseScale,
  rectsOf,
  resolveEdgeLabelSizeToken,
  isNarrowCardScene,
  resolveSceneAtPaintZoom,
  resolveZoom,
  sameRects,
  scaleEdgeLabelMeasurer,
  sceneContentSize,
  sceneViewportFit,
  scenePlacement,
  WHEEL_ZOOM_RATE,
  ZOOM_STEP_RATIO,
  type DiagramSceneCamera,
  type DiagramSceneSize,
  type SceneLayoutInput,
  type SceneModel,
  type SceneNodeModel,
  type SceneOccurrenceRef,
} from "@sentropic/diagram-canvas/diagramSceneModel";
import type { ResolvedSceneFigureProps } from "../DiagramSceneFigure.js";
import { defined } from "./css.js";
import { measureRenderedSceneFont, type BrowserCardMeasure } from "./diagramFontMeasure.js";
import { committedWorldScale, measureRenderedBounds, shouldRefitRenderedBounds } from "./diagramRenderedBounds.js";
import { useLiveDiagramLayout } from "./useLiveDiagramLayout.js";

/** The phone column width the Portrait 9:16 mode lays the scene out at. */
const PORTRAIT_LAYOUT_WIDTH = 390;
const NO_PRESETS: readonly (readonly SceneOccurrenceRef[])[] = [];
const BASE_METRICS = ["gapMin", "gapMinBlock", "gapBase", "gapBaseBlock", "trackSpacing", "trackSpacingBlock", "labelBand", "gapMax", "bundleLabelMaxWidth"];
const R7_METRICS = ["zoneGutter", "routeSpacing", "routeBorderClearance", "edgeCornerRadius", "linkStrokeWidth", "linkRelatedStrokeWidth", "linkEmphasisStrokeWidth"];

type Rects = ReadonlyMap<string, Rect>;

/** Measured frame, theme tokens and reader requests. Everything else is derived in render. */
interface CameraState {
  folds: readonly SceneOccurrenceRef[];
  portraitOverride?: boolean | undefined;
  browserMeasure?: BrowserCardMeasure | undefined;
  tokenMetrics: Record<string, number>;
  frameWidth?: number | undefined;
  frameHeight?: number | undefined;
  viewWidth?: number | undefined;
  windowHeight?: number | undefined;
  controlsHeight: number;
  scrollbarHeight: number;
  maxDisplayScale?: number | undefined;
  minReadableScale?: number | undefined;
  /** A reader zoom lasts until the next resize, fold, font load or document. */
  requestedZoom?: number | undefined;
  viewAll: boolean;
  nativeFullscreen: boolean;
  fallbackFullscreen: boolean;
  renderedBounds?: { scene: SceneModel; bounds: Rect; scale: number } | undefined;
}

/** Portrait stacks the zones: it drops the wide grid and keeps its reading order. */
function portraitHints(hints: LayoutHints | undefined): LayoutHints | undefined {
  if (hints?.composition === undefined) return hints;
  const { composition, ...rest } = hints;
  const order = composition.grids?.root?.transverse_bands?.flatMap((band) => band.items) ?? [];
  return rest.rootOrder === undefined && order.length > 0 ? { ...rest, rootOrder: order } as LayoutHints : rest;
}

/**
 * State, layout, camera and fold transition of `DiagramSceneFigure`.
 *
 * Layout, routing, fit and zoom arithmetic all come from
 * `@sentropic/diagram-canvas`; this hook only binds them to the measured DOM.
 * Raw state lives in a ref: an action reads the value the previous one wrote,
 * even when several run before the next render (two wheel events, a zoom
 * followed by `getCamera`). `live` holds what the last render derived from it.
 */
export function useDiagramScene(props: ResolvedSceneFigureProps) {
  const { document: source, view, presentation } = props;
  const [, setRevision] = useState(0);
  const render = () => setRevision((revision) => revision + 1);
  const latestProps = useRef(props);
  latestProps.current = props;

  const stateRef = useRef<CameraState | null>(null);
  stateRef.current ??= {
    folds: props.defaultFolds ?? collapsedOccurrencesOf(view),
    tokenMetrics: {}, controlsHeight: 0, scrollbarHeight: 0,
    viewAll: false, nativeFullscreen: false, fallbackFullscreen: false,
  };
  const state = stateRef.current;
  function update(patch: Partial<CameraState>) {
    if (Object.entries(patch).every(([key, value]) => Object.is(state[key as keyof CameraState], value))) return;
    Object.assign(state, patch);
    render();
  }

  // Work that has to read or scroll the DOM once the pending state is painted.
  const commitQueue = useRef<(() => void)[]>([]);
  function afterCommit(run: () => void) {
    commitQueue.current.push(run);
    render();
  }

  const figureRef = useRef<HTMLElement>(null);
  const controlsRef = useRef<HTMLDivElement>(null);
  const frameRef = useRef<HTMLDivElement>(null);
  const viewportRef = useRef<HTMLDivElement>(null);
  const fittedFonts = useRef<Promise<FontFaceSet> | undefined>(undefined);
  const ownedCache = useMemo(() => createLayoutCache(), []);
  const instance = useId();

  /* ── what a new document, fold or `portrait` prop resets ───────── */

  const collapsed = props.collapsed ?? state.folds;
  const foldKey = [...collapsed].sort().join("\0");
  const previous = useRef({ documentId: source.documentId, foldKey, portrait: props.portrait });
  const documentChanged = previous.current.documentId !== source.documentId;
  if (documentChanged) {
    state.viewAll = false;
    state.browserMeasure = undefined;
    state.renderedBounds = undefined;
    fittedFonts.current = undefined;
  }
  if (documentChanged || previous.current.foldKey !== foldKey) {
    // Every fold or unfold, controlled or not, returns to the fit.
    state.requestedZoom = undefined;
    commitQueue.current.push(scrollToStart);
  }
  if (previous.current.portrait !== props.portrait) state.portraitOverride = undefined;
  previous.current = { documentId: source.documentId, foldKey, portrait: props.portrait };
  useLayoutEffect(() => {
    if (state.nativeFullscreen || state.fallbackFullscreen) exitFullscreen();
  }, [source.documentId]);

  /* ── layout ────────────────────────────────────────────────────── */

  const [pageLanguage, setPageLanguage] = useState<string>();
  useLayoutEffect(() => {
    const root = figureRef.current?.ownerDocument.documentElement;
    if (root === undefined) return;
    const update = () => setPageLanguage(root.lang);
    update();
    const observer = new MutationObserver(update);
    observer.observe(root, { attributes: true, attributeFilter: ["lang"] });
    return () => observer.disconnect();
  }, []);
  const locale = resolveSceneLocale(source.profileRefs, props.locale, props.hostLocale ?? pageLanguage);
  const strings = resolveSceneLabels(locale, props.labels);
  const textOptions = sceneLabelOptions(source.profileRefs, props.labels, props.locale, props.hostLocale ?? pageLanguage);
  const fullscreen = state.nativeFullscreen || state.fallbackFullscreen;
  const { frameWidth, viewAll } = state;
  const archimate = isArchimateDocument(source);
  const narrowFrame = frameWidth !== undefined && isNarrowLayoutWidth(frameWidth, source.profileRefs);
  const narrowCardFrame = isNarrowCardScene(frameWidth, source.profileRefs);
  const portraitOverride = state.portraitOverride ?? props.portrait;
  const portraitActive = portraitOverride ?? (props.targetWidth === undefined && props.hints?.composition === undefined
    && ((narrowCardFrame && !props.fitToWindow) || (narrowFrame && strings.portrait !== undefined)));
  const phoneKeepsWideCards = portraitActive && narrowCardFrame && !props.fitToWindow && props.hints?.composition === undefined;
  const hints = portraitActive ? portraitHints(props.hints) : props.hints;
  const layoutWidth = portraitActive
    ? PORTRAIT_LAYOUT_WIDTH
    : props.targetWidth ?? (hints?.composition === undefined && narrowFrame ? frameWidth : undefined);

  const hostMeasure = props.measure === defaultCardMeasure ? undefined : props.measure;
  const cardMeasure = useMemo(
    () => sceneCardMeasure(hostMeasure ?? state.browserMeasure ?? defaultCardMeasure),
    [hostMeasure, state.browserMeasure],
  );
  const measureLines = useMemo(() => props.measureLines ?? cardLineMeasurer(cardMeasure), [props.measureLines, cardMeasure]);
  const measures = useMemo(() => {
    const forCard = (folded: boolean) => props.measureLines === undefined
      ? cardMeasure
      : cardMeasureFromLines(props.measureLines, folded, cardMeasure);
    return { open: forCard(false), folded: forCard(true), zone: cardMeasure };
  }, [props.measureLines, cardMeasure]);

  const metricsKey = JSON.stringify({ ...state.tokenMetrics, ...props.metrics });
  const metrics = useMemo(() => JSON.parse(metricsKey) as Record<string, number>, [metricsKey]);
  const minReadableScale = archimate ? ARCHIMATE_MIN_READABLE_SCALE : state.minReadableScale;
  const portraitScale = isNarrowLayoutWidth(layoutWidth ?? DEFAULT_SCENE_TARGET_WIDTH) && hints?.composition === undefined
    ? resolveMinReadableScale(minReadableScale, sceneMaxDisplayScale(source, state.maxDisplayScale))
    : undefined;
  const resolveGlyph = (props.resolveGlyph ?? getDiagramGlyph) as typeof getDiagramGlyph;
  const onRouteLabels = props.onRouteLabels === true || portraitActive;

  // What the layout and the paint-zoom resolution both read.
  const shared = defined({
    document: source, view, presentation, resolveGlyph, measureLines, metrics,
    iconBindings: props.iconBindings,
    strictIcons: props.strictIcons ?? true,
    depthParityStart: props.depthParityStart,
    legend: props.legend,
    ...textOptions,
    legendLabels: props.legendLabels,
    palette: props.palette,
    compactPortrait: portraitActive || undefined,
  });
  const layoutInput = defined({
    ...shared,
    phoneKeepsWideCards: phoneKeepsWideCards || undefined,
    cache: props.layoutCache ?? ownedCache,
    registry: props.registry,
    bindings: props.bindings,
    collapsed,
    authoredGeometry: props.authoredGeometry,
    hints,
    rowPack: props.rowPack,
    targetWidth: layoutWidth,
    minReadableScale: portraitScale,
  }) as SceneLayoutInput;
  // Plain data compares by content: an inline literal in the host's JSX is a
  // new object on every render and must not lay the scene out again.
  const contentKey = JSON.stringify([
    props.authoredGeometry, hints, props.rowPack, props.iconBindings, props.strictIcons, props.depthParityStart,
    props.legend, textOptions, props.legendLabels, props.palette,
  ]);
  const layoutKeys = [
    source, source.revision, view, presentation, props.registry, props.bindings, props.resolveGlyph, props.layoutCache,
    measureLines, measureLines.version, metricsKey, contentKey, layoutWidth, portraitActive, phoneKeepsWideCards, portraitScale,
  ];
  const { result: layout, pending } = useLiveDiagramLayout(layoutInput, layoutKeys, props.foldPresets ?? NO_PRESETS);

  const laidOut = layout.status === "laid-out" ? layout : undefined;
  const maxDisplayScale = sceneMaxDisplayScale(source, state.maxDisplayScale, laidOut?.fit.erdScale);
  const narrowCards = laidOut?.fit.narrowCards === true;
  const stackedHeader = !narrowCards && frameWidth !== undefined && isNarrowLayoutWidth(frameWidth);
  const architecture = useMemo(() => architectureLinks(source, view, hints, presentation), [source, view, contentKey, portraitActive, presentation]);
  const r7Mode = architecture || isR7ConnectorPresentation(presentation, view, source);

  /* ── scene at the paint zoom ───────────────────────────────────── */

  const fullscreenHeight = !fullscreen
    ? undefined
    : state.frameHeight ?? (state.windowHeight === undefined ? undefined : Math.max(0, state.windowHeight - state.controlsHeight));
  const fitDrawingHeight = narrowCardFrame && portraitOverride !== false && !fullscreen && !props.fitToWindow;
  const sceneFitInput = defined({
    // Before the frame is measured (server render, hidden mount) the fit box
    // is the nominal 16:9 box of the layout target width.
    viewWidth: frameWidth ?? props.targetWidth ?? DEFAULT_SCENE_TARGET_WIDTH,
    phoneLegendsBelowFrame: frameWidth === undefined ? "links" as const : "all" as const,
    windowHeight: state.windowHeight ?? Number.POSITIVE_INFINITY,
    architecture,
    portrait: narrowCards || undefined,
    viewHeight: fullscreenHeight,
    fitDrawingHeight: fitDrawingHeight || undefined,
    unconstrained: (viewAll && !fitDrawingHeight) || undefined,
    maxDisplayScale,
    minReadableScale,
    fitToWindow: props.fitToWindow || undefined,
  });
  const scene = useMemo<SceneModel | undefined>(
    () => laidOut === undefined
      ? undefined
      : resolveSceneAtPaintZoom(laidOut, { ...shared, ...(onRouteLabels ? { onRouteLabels: true } : {}) }, sceneFitInput, false),
    [laidOut, JSON.stringify(sceneFitInput), onRouteLabels, ...layoutKeys],
  );
  const sceneRects = useMemo<Rects>(() => (scene === undefined ? new Map() : rectsOf(scene)), [scene]);

  /* ── camera ────────────────────────────────────────────────────── */

  const bounds = state.renderedBounds?.scene === scene ? state.renderedBounds?.bounds : scene?.bounds;
  const portraitFullHeight = !fitDrawingHeight && portraitActive && !fullscreen && props.fitToWindow !== true && !viewAll && bounds !== undefined && bounds.width > 0;
  const fitInput = {
    ...(bounds === undefined ? {} : { bounds }),
    ...sceneFitInput,
    ...(portraitFullHeight ? {
      fitFullWidth: true,
      viewHeight: Math.ceil((bounds.height * Math.min(maxDisplayScale, (sceneFitInput.viewWidth - 2) / bounds.width) + 2) * 64) / 64,
    } : {}),
  };
  const { fit, height: viewportHeight } = sceneViewportFit(fitInput, state.viewWidth, state.scrollbarHeight,
    !!(scene?.linkLegend?.belowFrame || scene?.processLegend?.belowFrame));
  const committedScale = viewAll || fullscreen ? undefined : laidOut?.fit.erdScale;
  const zoom = resolveZoom(state.requestedZoom ?? committedScale, fit);
  const readout = zoomReadout(zoom, fit.maxZoom);
  const placementAt = (scale: number) => scenePlacement(bounds, scale, scale > fit.zoom
    ? { fitWidth: state.viewWidth ?? fit.fitWidth, fitHeight: Math.max(0, viewportHeight - state.scrollbarHeight) }
    : fit);
  const placement = placementAt(zoom);

  /* ── fold transition ───────────────────────────────────────────── */

  const transition = useRef({
    origin: undefined as Rects | undefined,
    progress: 1,
    easing: (value: number) => value,
    duration: 0,
    startedAt: 0,
    frame: undefined as number | undefined,
    /** The rectangles on screen after the last commit, interpolated ones included. */
    shown: undefined as Rects | undefined,
    target: undefined as Rects | undefined,
    documentId: undefined as string | undefined,
  }).current;
  // Decided while rendering a new scene, so its first frame already paints the
  // displayed rectangles, never a jump.
  if (transition.target !== sceneRects) {
    const from = transition.shown;
    const sameDocument = transition.documentId === source.documentId;
    transition.target = sceneRects;
    transition.documentId = source.documentId;
    const reduced = () => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches === true;
    const duration = from === undefined || !sameDocument || sameRects(from, sceneRects) || reduced()
      ? 0
      : foldTransitionMs(props.cameraTransitionMs, token("--st-component-diagramScene-transitionDuration"));
    Object.assign(transition, duration > 0
      ? { origin: from, progress: 0, duration, easing: parseEasing(token("--st-foundation-motion-easing")), startedAt: performance.now() }
      : { origin: undefined, progress: 1 });
  }
  const { origin } = transition;
  const animating = origin !== undefined;
  const eased = animating ? transition.easing(transition.progress) : 1;
  const displayed = animating ? displayedRects(origin, sceneRects, eased) : sceneRects;
  function stopFrames() {
    if (transition.frame !== undefined) cancelAnimationFrame(transition.frame);
    transition.frame = undefined;
  }
  function settle() {
    stopFrames();
    if (transition.origin === undefined) return;
    Object.assign(transition, { origin: undefined, progress: 1 });
    render();
  }
  function step() {
    transition.frame = undefined;
    if (transition.origin === undefined) return;
    const elapsed = performance.now() - transition.startedAt;
    if (elapsed >= transition.duration) {
      settle();
      return;
    }
    transition.progress = elapsed / transition.duration;
    transition.frame = requestAnimationFrame(step);
    render();
  }
  useLayoutEffect(() => {
    transition.shown = displayed;
    if (animating) transition.frame ??= requestAnimationFrame(step);
    else stopFrames();
  });

  const live = useRef({ scene, fit, zoom, placement, r7Mode, cardMeasure });
  live.current = { scene, fit, zoom, placement, r7Mode, cardMeasure };

  /* ── DOM reads ─────────────────────────────────────────────────── */

  function token(name: string, style?: CSSStyleDeclaration): string | undefined {
    if (frameRef.current === null) return undefined;
    return (style ?? getComputedStyle(frameRef.current)).getPropertyValue(name).trim() || undefined;
  }

  /** A length token in px. `calc()` and friends are resolved by a hidden probe. */
  function lengthToken(name: string, frame: HTMLElement, style: CSSStyleDeclaration): number | undefined {
    const raw = token(name, style);
    if (raw === undefined) return undefined;
    const context = {
      rootFontSize: parseFloat(getComputedStyle(frame.ownerDocument.documentElement).fontSize),
      elementFontSize: parseFloat(style.fontSize),
    };
    const parsed = parseCssLengthPx(raw, context);
    if (parsed !== undefined || !/^(calc|min|max|clamp)\(/i.test(raw)) return parsed;
    const probe = frame.ownerDocument.createElement("span");
    probe.style.cssText = "position:absolute;visibility:hidden;pointer-events:none";
    probe.style.fontSize = raw;
    if (probe.style.fontSize === "") return undefined;
    frame.appendChild(probe);
    try {
      return parseCssLengthPx(getComputedStyle(probe).fontSize, context);
    } finally {
      probe.remove();
    }
  }

  /** Read again on every measure and camera input, so a theme change applies. Returns whether anything moved. */
  function readCameraTokens(): boolean {
    const frame = frameRef.current;
    if (frame === null) return false;
    const style = getComputedStyle(frame);
    const values: Record<string, number> = {};
    const read = (key: string, value: number | undefined) => {
      if (value !== undefined && Number.isFinite(value)) values[key] = value;
    };
    const number = (name: string) => parseFloat(token(`--st-component-diagramScene-${name}`, style) ?? "");
    const length = (name: string) => lengthToken(`--st-component-diagramScene-${name}`, frame, style);
    for (const key of BASE_METRICS) read(key, number(key));
    read("labelMargin", number("labelPadding"));
    if (live.current.r7Mode) {
      for (const key of [...R7_METRICS, "containerPadding"]) read(key, length(key));
      read("edgeLabelSize", resolveEdgeLabelSizeToken(length("edgeLabelSize"), length("edgeLabelFontSize")));
    } else {
      read("containerPadding", number("containerPadding"));
    }
    const scales = {
      maxDisplayScale: parseScale(token("--st-component-diagramScene-maxDisplayScale", style)),
      minReadableScale: parseScale(token("--st-component-diagramScene-minReadableScale", style)),
    };
    const metricsMoved = JSON.stringify(values) !== JSON.stringify(state.tokenMetrics);
    const moved = metricsMoved || scales.maxDisplayScale !== state.maxDisplayScale || scales.minReadableScale !== state.minReadableScale;
    if (metricsMoved) ownedCache.clear();
    if (moved) update({ ...scales, ...(metricsMoved ? { tokenMetrics: values } : {}) });
    return moved;
  }

  // The first read of a scene fits; a later one refits only when it differs by
  // more than the measurement granularity. A running transition paints
  // interpolated rectangles: no read happens until it settles.
  function readRenderedBounds() {
    const { scene: current, zoom: painted, fit: range } = live.current;
    const frame = frameRef.current;
    if (frame === null || current === undefined || transition.origin !== undefined) return;
    const retry = state.browserMeasure?.refitOverflowingTitle?.(frame, current);
    if (retry) { update({ browserMeasure: retry }); return; }
    const scale = committedWorldScale(frame, painted);
    const next = measureRenderedBounds(frame, current.bounds, painted, Math.min(DEFAULT_MIN_READABLE_SCALE, range.minZoom, scale));
    const before = state.renderedBounds?.scene === current ? state.renderedBounds : undefined;
    if (next === undefined || !shouldRefitRenderedBounds(before?.bounds, next, before === undefined ? scale : Math.min(before.scale, scale))) return;
    update({ renderedBounds: { scene: current, bounds: next, scale } });
  }

  function scrollToStart() {
    const viewport = viewportRef.current;
    if (viewport === null) return;
    viewport.scrollLeft = 0;
    viewport.scrollTop = 0;
  }
  function resetToFit() {
    update({ requestedZoom: undefined });
    afterCommit(scrollToStart);
  }

  const frameHeights = useRef<{ frame?: number; viewport: number }>({ viewport: 0 });
  function measureFrame(resized = false) {
    const frame = frameRef.current;
    if (frame === null) return;
    const viewport = viewportRef.current;
    const inFullscreen = state.nativeFullscreen || state.fallbackFullscreen;
    const width = frame.clientWidth > 0 ? frame.clientWidth : inFullscreen && window.innerWidth > 0 ? window.innerWidth : undefined;
    const outerHeight = viewport?.offsetHeight ?? 0;
    // The frame grows with its viewport when a scrollbar appears. Refit when
    // its height changes independently of that growth.
    const before = frameHeights.current;
    const heightChanged = before.frame !== undefined && frame.clientHeight !== before.frame
      && frame.clientHeight - before.frame !== outerHeight - before.viewport;
    frameHeights.current = { frame: frame.clientHeight, viewport: outerHeight };
    const windowHeight = window.innerHeight > 0 ? window.innerHeight : undefined;
    const refit = resized || heightChanged || width !== state.frameWidth || windowHeight !== state.windowHeight;
    update({
      frameWidth: width,
      frameHeight: frame.clientHeight > 0 ? frame.clientHeight : undefined,
      controlsHeight: controlsRef.current?.offsetHeight ?? 0,
      viewWidth: viewport?.clientWidth || width,
      scrollbarHeight: outerHeight - (viewport?.clientHeight ?? 0),
      windowHeight,
    });
    readCameraTokens();
    if (!refit) return;
    resetToFit();
    afterCommit(readRenderedBounds);
  }

  function refitForFonts() {
    const frame = frameRef.current;
    const { scene: current, cardMeasure: measure } = live.current;
    if (frame === null || current === undefined) return;
    const { measure: propMeasure, measureLines: propLines } = latestProps.current;
    const ready = document.fonts?.ready;
    const useBrowser = propLines === undefined && (propMeasure === undefined || propMeasure === defaultCardMeasure);
    const fontsChanged = ready !== fittedFonts.current;
    if (!fontsChanged && (!useBrowser || state.browserMeasure !== undefined)) return;
    fittedFonts.current = ready;
    if (useBrowser) update({ browserMeasure: measureRenderedSceneFont(frame, current, measure, {
      prewarm: props.foldPresets?.length ? presentation : undefined,
    }) });
    if (fontsChanged) resetToFit();
    else if (state.browserMeasure === undefined) return;
    afterCommit(readRenderedBounds);
  }

  /* ── camera actions ────────────────────────────────────────────── */

  const currentZoom = () => resolveZoom(state.requestedZoom, live.current.fit);

  function applyZoom(next: number) {
    const { fit: range, zoom: painted, placement: at } = live.current;
    const target = clampZoom(next, range);
    const viewport = viewportRef.current;
    const moved = target !== currentZoom();
    // A request is recorded whatever its value: only a reset ends it.
    update({ requestedZoom: target });
    if (!moved || viewport === null) return;
    // Keep the centre of the viewport where scrolling allows.
    const x = (viewport.scrollLeft + viewport.clientWidth / 2 - at.translateX) / painted;
    const y = (viewport.scrollTop + viewport.clientHeight / 2 - at.translateY) / painted;
    afterCommit(() => {
      const { zoom: scale, placement: placed } = live.current;
      viewport.scrollLeft = x * scale + placed.translateX - viewport.clientWidth / 2;
      viewport.scrollTop = y * scale + placed.translateY - viewport.clientHeight / 2;
    });
  }
  function setZoom(next: number) {
    if (!Number.isFinite(next)) return;
    // New tokens change the zoom range: clamp against the one they produce.
    if (readCameraTokens()) afterCommit(() => applyZoom(next));
    else applyZoom(next);
  }
  const zoomIn = () => setZoom(currentZoom() * ZOOM_STEP_RATIO);
  const zoomOut = () => setZoom(currentZoom() / ZOOM_STEP_RATIO);
  function fitToFrame() {
    // The DOM still shows the scene of before this call: read it only when
    // neither a running transition nor new tokens are about to replace it.
    const settled = transition.origin === undefined;
    settle();
    if (!readCameraTokens() && settled) readRenderedBounds();
    resetToFit();
  }

  function forgetOverviewBounds() {
    if (state.renderedBounds !== undefined && state.renderedBounds.scale < DEFAULT_MIN_READABLE_SCALE) state.renderedBounds = undefined;
  }
  function setFullscreenState(native: boolean, fallback: boolean) {
    update({ nativeFullscreen: native, fallbackFullscreen: fallback });
    afterCommit(() => measureFrame(true));
  }
  function enterFullscreen() {
    const target = figureRef.current;
    if (target === null) return;
    const owner = target.ownerDocument;
    if (typeof target.requestFullscreen === "function" && owner.fullscreenEnabled !== false) {
      const entered = () => {
        const native = owner.fullscreenElement === target;
        setFullscreenState(native, !native);
      };
      try {
        void Promise.resolve(target.requestFullscreen()).then(entered, () => setFullscreenState(false, true));
        return;
      } catch {
        // Fall back to the fixed-position overlay.
      }
    }
    setFullscreenState(false, true);
  }
  function exitFullscreen() {
    const target = figureRef.current;
    const owner = target?.ownerDocument;
    if (owner !== undefined && owner.fullscreenElement === target && typeof owner.exitFullscreen === "function") {
      update({ fallbackFullscreen: false });
      try {
        void Promise.resolve(owner.exitFullscreen()).then(
          () => setFullscreenState(owner.fullscreenElement === target, false),
          () => setFullscreenState(false, false),
        );
        return;
      } catch {
        // Clear the local state below.
      }
    }
    if (state.nativeFullscreen || state.fallbackFullscreen) setFullscreenState(false, false);
  }
  function toggleFullscreen() {
    readCameraTokens();
    forgetOverviewBounds();
    if (state.nativeFullscreen || state.fallbackFullscreen) exitFullscreen();
    else enterFullscreen();
  }

  function setViewAll(enabled: boolean) {
    if (enabled === state.viewAll) return;
    settle();
    readCameraTokens();
    const leavingFullscreen = !enabled && (state.nativeFullscreen || state.fallbackFullscreen);
    update({ renderedBounds: undefined, viewAll: enabled });
    if (leavingFullscreen) exitFullscreen();
    resetToFit();
    if (!leavingFullscreen) afterCommit(readRenderedBounds);
  }
  const toggleViewAll = () => setViewAll(!state.viewAll);
  const togglePortrait = () => {
    const next = !portraitActive;
    update({ portraitOverride: next });
    // Tell the host, like Svelte's bindable `portrait` write: the resolved
    // callback writes a host signal back and calls `onPortraitChange`.
    latestProps.current.onPortraitChange?.(next);
  };

  function getCamera(): DiagramSceneCamera {
    const { fit: range } = live.current;
    const scale = currentZoom();
    const placed = placementAt(scale);
    return {
      zoom: scale, readout: zoomReadout(scale, range.maxZoom), minZoom: range.minZoom, maxZoom: range.maxZoom,
      fitZoom: range.zoom, pans: placed.overflowX || placed.overflowY,
    };
  }

  /* ── folds ─────────────────────────────────────────────────────── */

  const pendingFocus = useRef<{ node: string; fold: SceneOccurrenceRef; collapsed: boolean } | undefined>(undefined);
  function toggleFold(node: SceneNodeModel) {
    const occurrence = node.foldOccurrence ?? node.occurrence;
    const current = latestProps.current.collapsed ?? state.folds;
    const collapse = !current.includes(occurrence);
    const next = collapse ? [...current, occurrence] : current.filter((id) => id !== occurrence);
    pendingFocus.current = { node: node.occurrence, fold: occurrence, collapsed: collapse };
    if (latestProps.current.collapsed === undefined) update({ folds: next });
    latestProps.current.onFoldChange?.(next, { occurrence, collapsed: collapse });
  }
  const select = (event: { entityId: string }) => latestProps.current.onSelect?.(event);

  // Folding replaces the toggle in the DOM: give the focus to its successor,
  // unless the reader has moved on meanwhile.
  useLayoutEffect(() => {
    const wanted = pendingFocus.current;
    if (wanted === undefined || pending || collapsed.includes(wanted.fold) !== wanted.collapsed) return;
    pendingFocus.current = undefined;
    const viewport = viewportRef.current;
    const active = viewport?.ownerDocument.activeElement;
    if (viewport === null || (active && active !== viewport.ownerDocument.body && !viewport.contains(active))) return;
    for (const candidate of viewport.querySelectorAll<HTMLElement>("[data-scene-occurrence]")) {
      if (candidate.dataset["sceneOccurrence"] !== wanted.node) continue;
      candidate.querySelector<HTMLElement>("button[aria-expanded]")?.focus({ preventScroll: true });
      return;
    }
  });

  /* ── effects ───────────────────────────────────────────────────── */

  useLayoutEffect(() => {
    // The painted zoom is the clamped request: a later, wider range must not
    // bring back a value the reader never saw.
    if (state.requestedZoom !== undefined) state.requestedZoom = zoom;
    for (const run of commitQueue.current.splice(0)) run();
  });
  useLayoutEffect(() => {
    if (!animating) readRenderedBounds();
  }, [scene, animating]);
  useLayoutEffect(() => {
    readCameraTokens();
  }, [r7Mode]);
  useEffect(() => {
    if (scene === undefined || state.browserMeasure !== undefined) return;
    let active = true;
    void document.fonts?.ready.then(() => { if (active) refitForFonts(); });
    return () => { active = false; };
  }, [scene]);

  useEffect(() => { latestProps.current.onLayout?.(layout); }, [layout]);
  const publishedSize = useRef<DiagramSceneSize | undefined>(undefined);
  useEffect(() => {
    const size = sceneContentSize(layout);
    if (publishedSize.current?.width === size.width && publishedSize.current.height === size.height) return;
    publishedSize.current = size;
    latestProps.current.onSizeChange?.(size);
  }, [layout]);
  useEffect(() => {
    latestProps.current.onCameraChange?.(getCamera());
  }, [zoom, readout, fit.minZoom, fit.maxZoom, fit.zoom, placement.overflowX, placement.overflowY]);

  // Listeners read refs only, so the closures of the first render stay valid.
  useLayoutEffect(() => {
    const frame = frameRef.current;
    const viewport = viewportRef.current;
    if (frame === null || viewport === null) return;
    measureFrame();
    const owner = frame.ownerDocument;
    const { fonts } = owner;
    const onResize = () => measureFrame(true);
    const onFullscreenChange = () => {
      const native = owner.fullscreenElement === figureRef.current;
      if (native === state.nativeFullscreen) return;
      forgetOverviewBounds();
      setFullscreenState(native, native ? false : state.fallbackFullscreen);
    };
    // Ctrl + wheel, and the trackpad pinch browsers report the same way. Not
    // passive, so the page does not zoom as well; a plain wheel scrolls.
    const onWheel = (event: WheelEvent) => {
      if (!event.ctrlKey && !event.metaKey) return;
      event.preventDefault();
      setZoom(currentZoom() * Math.exp(-event.deltaY * WHEEL_ZOOM_RATE));
    };
    const observer = typeof ResizeObserver === "undefined" ? undefined : new ResizeObserver(() => measureFrame());
    observer?.observe(frame);
    observer?.observe(viewport);
    window.addEventListener("resize", onResize);
    owner.addEventListener("fullscreenchange", onFullscreenChange);
    fonts?.addEventListener?.("loadingdone", refitForFonts);
    viewport.addEventListener("wheel", onWheel, { passive: false });
    const figure = figureRef.current;
    return () => {
      observer?.disconnect();
      window.removeEventListener("resize", onResize);
      owner.removeEventListener("fullscreenchange", onFullscreenChange);
      fonts?.removeEventListener?.("loadingdone", refitForFonts);
      viewport.removeEventListener("wheel", onWheel);
      if (owner.fullscreenElement === figure && figure !== null) void owner.exitFullscreen?.()?.catch(() => undefined);
      stopFrames();
      ownedCache.dispose();
    };
  }, []);

  /* ── paint variables ───────────────────────────────────────────── */

  const edgeCornerRadius = metrics["edgeCornerRadius"] ?? DEFAULT_EDGE_CORNER_RADIUS;
  const labelSize = metrics["edgeLabelSize"];
  const labelLineHeight = useMemo(
    () => scaleEdgeLabelMeasurer(measureLines, r7Mode ? labelSize : undefined)({ text: "Mg", role: "edge-label", availableWidth: 400, allocatedLines: 1, folded: false }).height,
    [measureLines, r7Mode, labelSize],
  );
  const overviewSize = scene?.overviewEdgeLabelSize;
  const variable = (name: string, value: number | undefined) => (value === undefined ? "" : `;--st-diagram-${name}:${value}px`);
  const viewportStyle = [
    `height:${viewportHeight}px`,
    fullscreen || fitDrawingHeight || portraitFullHeight ? "" : props.fitToWindow
      ? ";max-height:calc(100vh - 24px);max-width:100%;margin-inline:auto"
      : `;aspect-ratio:${narrowCards ? NARROW_FIT_ASPECT : FIT_ASPECT}`,
    `;overflow-x:${placement.overflowX ? "auto" : "hidden"};overflow-y:${placement.overflowY ? "auto" : "hidden"}`,
    `;--st-diagram-zoom:${zoom};--st-diagram-label-line-height:${labelLineHeight}px`,
    r7Mode ? [
      variable("edge-label-size", props.metrics?.edgeLabelSize !== undefined || labelSize !== DEFAULT_EDGE_LABEL_SIZE ? labelSize : undefined),
      variable("link-stroke-width", props.metrics?.linkStrokeWidth),
      variable("link-related-stroke-width", props.metrics?.linkRelatedStrokeWidth),
      variable("link-emphasis-stroke-width", props.metrics?.linkEmphasisStrokeWidth),
    ].join("") : "",
    variable("overview-edge-label-size", overviewSize),
    variable("overview-edge-label-line-height", overviewSize === undefined ? undefined : labelLineHeight * overviewSize / (labelSize ?? DEFAULT_EDGE_LABEL_SIZE)),
  ].join("");

  return {
    figureRef, controlsRef, frameRef, viewportRef, instance, strings,
    figureLanguage: props.locale !== undefined || props.hostLocale !== undefined || locale === "fr" ? locale : undefined,
    scene, layout, pending, architecture, metrics, edgeCornerRadius, measures, resolveGlyph,
    narrowCards, stackedHeader, portraitActive, fullscreen, fallbackFullscreen: state.fallbackFullscreen,
    fullscreenMode: state.nativeFullscreen ? "native" : state.fallbackFullscreen ? "fallback" : undefined,
    viewAll, fit, zoom, readout, placement, viewportStyle,
    animating, eased, displayed, origin,
    currentZoom, setZoom, zoomIn, zoomOut, fitToFrame, setViewAll, toggleViewAll, togglePortrait, toggleFullscreen, exitFullscreen, getCamera, toggleFold, select,
  };
}

export type DiagramSceneState = ReturnType<typeof useDiagramScene>;
