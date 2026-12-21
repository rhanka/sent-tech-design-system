<script lang="ts">
  import { createLiveFoldLayout } from "@sentropic/diagram-canvas/liveFoldLayout";
  import { getDiagramGlyph } from "./diagram-icons/registry.js";
  import { tick, untrack } from "svelte";
  import { Maximize2, Minimize2, Minus, Phone, Plus, Scan } from "./lucide/index.js";
  import { getProfilePainter } from "@sentropic/diagram-canvas/profile-painters";
  import {
    isArchimateNode,
    ARCHIMATE_MAX_DISPLAY_SCALE, ARCHIMATE_MIN_READABLE_SCALE, isArchimateDocument,
    clampZoom,
    createLayoutCache,
    DEFAULT_MIN_READABLE_SCALE,
    FIT_ASPECT,
    NARROW_FIT_ASPECT,
    isNarrowLayoutWidth,
    architectureLinks,
    isR7ConnectorPresentation,
    resolveMinReadableScale,
    zoomReadout,
    type LayoutHints,
    type LayoutMetrics,
    type LayoutOptions,
    type LayoutResult,
    type LineMeasurer,
    type ProcessBoxModel,
    type StateBoxModel,
    type Rect,
    type RowPackOptions,
  } from "@sentropic/diagram-canvas";
  import Button from "./Button.svelte";
  import DiagramCard from "./DiagramCard.svelte";
  import DiagramZone from "./DiagramZone.svelte";
  import DiagramFoldToggle from "./DiagramFoldToggle.svelte";
  import IconButton from "./IconButton.svelte";
  import { committedWorldScale, measureRenderedBounds, shouldRefitRenderedBounds } from "./diagramRenderedBounds.js";
  import { measureRenderedSceneFont } from "./diagramFontMeasure.js";
  import Select from "./Select.svelte";
  import { DEFAULT_FLOW_TOKENS, type FlowTokens } from "@sentropic/diagram-canvas";
  import { INITIAL_FLOW_STATE, visibleOf, effectiveTarget, highlightOf, flowStateOf, reduce, describeTarget, announce, flowHitSize, stepChange, stepsOf, type FlowState, type FlowAction, type Visible, type StepChange, type EffectiveTarget, type FlowStrings } from "@sentropic/diagram-canvas/flowModel";
  import {
    supportsAuthoredGeometry,
    archimateFoldSide,
    cardLineMeasurer,
    cardMeasureFromLines,
    sceneCardMeasure,
    defaultCardMeasure,
    projectCardProps,
    projectZoneProps,
    type CardLineMeasure,
    type DiagramGlyphPaths,
  } from "./diagramCardModel.js";
  import {
    sceneBridges,
    type LinkBridges,
    collapsedOccurrencesOf,
    connectorDashArray, connectorDashPaint,
    connectorMarkerIds,
    connectorMarkerRef,
    connectorPath,
    DEFAULT_EDGE_CORNER_RADIUS,
    DEFAULT_EDGE_LABEL_SIZE,
    DEFAULT_SCENE_LABELS,
    parseCssLengthPx,
    resolveEdgeLabelSizeToken,
    extraConnectorMarkers,
    sceneContentSize,
    type DiagramSceneSize,
    type SceneLayoutCache,
    DEFAULT_SCENE_TARGET_WIDTH,
    displayedRects,
    foldTransitionMs,
    layoutScene,
    linkLegendBoxStyle,
    linkLegendSwatchGeometry,
    parseEasing,
    parseScale,
    rectsOf,
    resolveSceneAtPaintZoom,
    resolveZoom,
    sameRects,
    scaleEdgeLabelMeasurer,
    sceneConnectorMask,
    sceneLabelPillStyle,
    sceneFit,
    sceneNodesOnPlane,
    sceneTextRows,
    scenePlacement,
    WHEEL_ZOOM_RATE,
    ZOOM_STEP_RATIO,
    type Easing,
    type LinkLegendAnchor,
    type SceneDocument,
    type AuthoredCombinedLegend,
    type SceneLinkLegend,
    type SceneModel,
    type SceneNodeModel,
    type SceneOccurrenceRef,
    type SceneLayoutInput,
    type ScenePresentation,
    type SceneView,
  } from "@sentropic/diagram-canvas/diagramSceneModel";

  /**
   * `DiagramSceneFigure` — the generic scene host (DC-2a lot L4,
   * SPEC_EVOL_DC2A §4.3, §5, §6.7 and Appendix D; CARDS §7.6).
   *
   * The figure lays a scene out with the `@sentropic/diagram-canvas`
   * row-pack engine and draws it at emitted geometry with `DiagramCard` /
   * `DiagramZone`. It keeps no packer of its own.
   *
   * Camera (Z-1–Z-8). Readout 100 % is the maximum display scale (token
   * `diagramScene.maxDisplayScale`), never zoom 1: no input — buttons,
   * keys, Ctrl + wheel, pinch, `setZoom` — goes above it. The fit frames
   * the scene bounds plus the placed label boxes on both axes inside the
   * fit box `viewW × min(viewW × 9/16, 0.85 × windowH)`. Fit reaches the
   * whole rendered drawing, including below the readability preference.
   * Zooming in scrolls the overflowing axis from its start. The camera is never seeded from the
   * layout fit report. Zoom is a transform: it re-runs no layout.
   *
   * Folds. A fold toggle re-runs the whole layout, feeding the previous
   * orientation record back so a level keeps its orientation inside the
   * hysteresis band (O-4), reclamps the zoom into the new range, then
   * moves every box from its displayed to its new rectangle over the
   * `cameraTransitionMs` override or the `diagramScene.transitionDuration`
   * token capped at 100 ms, with the
   * `foundation.motion.easing` token. Under `prefers-reduced-motion:
   * reduce`, read at toggle time, the new geometry applies at once. A
   * toggle during a transition retargets from the displayed rectangles.
   *
   * The figure owns no model: the documents are props, and the fold state
   * is either controlled (`collapsed` + `onFoldChange`) or starts from
   * `defaultFolds` / the source view's fold groups.
   *
   * SSR-safe: `window`, `document` and the observers are read in effects
   * and handlers only; a server render draws the scene at its fit in a
   * nominal 16:9 box.
   */
  export interface DiagramSceneFigureLabels {
    navigator: string;
    step: string;
    scenario: string;
    count: string;
    node: string;
    previous: string;
    next: string;
    allScenarios: string;
    /** Accessible name of the camera control group. */
    controls: string;
    zoomIn: string;
    zoomOut: string;
    /** Visible text of the fit / reset control (« Ajuster »). */
    fit: string;
    /** Visible text of the whole-scene fit control (« Tout voir »). */
    viewAll?: string;
    /** Visible text of the portrait phone-layout control (« Portrait 9:16 »). */
    portrait?: string;
    /** Accessible name of the fullscreen control (« Plein écran »). */
    fullscreen?: string;
    /** Visible text of the Edit control, shown only for an enabled editing capability (V01). */
    edit?: string;
    /** Visible text of the Done control, shown while an editor activation is live (V02). */
    done?: string;
    /** Local explanation shown when an editor import fails (V02); {message} is the error text. */
    editorError?: (message: string) => string;
    /** Accessible name of the readout, e.g. « Zoom 85 % ». */
    zoomLevel: (percent: number) => string;
    /** Accessible name of the scrollable drawing region. */
    viewport: string;
    expand: (title: string) => string;
    collapse: (title: string) => string;
    /** Templates for a generated folded footer. {n} is the direct member count. */
    memberCount?: { one: string; other: string };
    /** Localized fallback label for containment relations without an explicit edge label (DE-1b). */
    contains?: string;
    /** Heading for the automatic link-style legend strip (DE-2). */
    legend?: string;
  }

  export interface DiagramSceneCamera {
    readonly zoom: number;
    /** `round(zoom / maxDisplayScale × 100)`. */
    readonly readout: number;
    readonly minZoom: number;
    readonly maxZoom: number;
    /** The zoom a fit or reset applies. */
    readonly fitZoom: number;
    readonly pans: boolean;
  }

  /** Profiles the embedded editor supports in this release (plan « Host contract »). */
  export type DiagramEditorProfile = "archimate@2" | "generic@2";
  // Instance scripts cannot export values (only props and function accessors):
  // the runtime list stays local, typed by the exported union.
  const DIAGRAM_EDITOR_PROFILES: readonly DiagramEditorProfile[] = ["archimate@2", "generic@2"];

  /**
   * What the host loader resolves to (plan « Release and acceptance » loader
   * example): the embedded UI entry's `attach` plus the resolved pack. The
   * figure only calls `attach`; the pack travels with it for the host.
   */
  export interface DiagramEditorLoaded {
    attach: (slot: HTMLElement, context: DiagramEditorSlotContext) => DiagramEditorAttachment | void;
  }

  /** Plain data and callbacks handed across the bundle boundary at attach (plan §3). */
  export interface DiagramEditorSlotContext {
    /** The host-trusted binding, passed through untouched. */
    readonly binding: unknown;
    /** The profile the loader resolved for. */
    readonly profile: DiagramEditorProfile;
    /** The scrollable drawing region, shared with the reader (one input owner). */
    readonly viewport: HTMLElement | undefined;
    /** The figure element hosting the slot (no nested figure). */
    readonly figure: HTMLElement | undefined;
    /** The actual camera readout; omits translation like the public readout. */
    getCamera: () => DiagramSceneCamera;
  }

  /** The attached editor's handle: the figure disposes it on Done, revocation or destruction. */
  export interface DiagramEditorAttachment {
    dispose: () => void;
  }

  /**
   * The host-trusted editing capability (plan « Host contract and interaction » §1–2).
   * Type-only on the reading path: the figure never imports editor code, never
   * prefetches, and calls `load` only when the reader explicitly chooses Edit.
   * `binding` is opaque to the figure — the host validates it against the
   * displayed source and the attached editor consumes it.
   */
  export interface DiagramSceneEditingCapability {
    /** `false` (or an absent capability) keeps the figure read-only. */
    enabled: boolean;
    /** The profile the host authorizes; must match the displayed single-profile source. */
    profile: DiagramEditorProfile;
    /** Host-trusted binding (project, document, view, storage…), passed through untouched. */
    binding: unknown;
    /** Lazy loader supplied by the opting-in application; resolves the matching pack and UI. */
    load: (profile: DiagramEditorProfile) => Promise<DiagramEditorLoaded>;
  }

  export interface DiagramSceneFigureProps {
    flows?: { fanOutMax?: number };
    scenario?: string | null;
    defaultScenario?: string;
    activeStep?: string | null;
    defaultActiveStep?: string;
    onStepChange?: (change: StepChange | null) => void;
    onScenarioChange?: (scenario: string | null) => void;
    onHighlightChange?: (target: EffectiveTarget | null) => void;
    document: SceneDocument;
    /** Retained source view (occurrences, fold groups). Optional: the engine synthesises one. */
    view?: SceneView;
    registry: LayoutOptions["registry"];
    bindings?: LayoutOptions["bindings"];
    presentation: ScenePresentation;
    linkBridges?: LinkBridges;
    /** Retain the authored rectangles, optionally with placement locks. */
    authoredGeometry?: SceneLayoutInput["authoredGeometry"];
    /** Declaration order (`rootOrder`, `ordering[parent]`) and the other layout hints. */
    hints?: LayoutHints;
    /** Runtime token numbers for the engine (gaps, caps). */
    metrics?: Partial<LayoutMetrics>;
    rowPack?: RowPackOptions;
    /** L-R7 report width. The measured path never re-packs on it (D-3). */
    targetWidth?: number;
    /**
     * Portrait 9:16 phone layout (DS-1): stacks zones vertically while keeping
     * every card box and aspect ratio identical to the wide layout, then zooms
     * out the camera to fit the full drawing width with zero horizontal overflow.
     */
    portrait?: boolean;
    /** Opt-in: give every leaf card a fold toggle (collapses to header-only). */
    foldableCards?: boolean;
    /** Opt-in: seat every regular edge label ON its route polyline with no leader. */
    onRouteLabels?: boolean;
    /** Card text measurer, shared by the cards, the zones and the layout. */
    measure?: CardLineMeasure;
    /** Layout line measurer. Defaults to the bridge over `measure`. */
    measureLines?: LineMeasurer;
    /** Controlled fold state: collapsed occurrence ids. */
    collapsed?: readonly SceneOccurrenceRef[];
    /** Initial collapsed occurrence ids when `collapsed` is not controlled. */
    defaultFolds?: readonly SceneOccurrenceRef[];
    title?: string;
    /** Accessible name of the figure. Defaults to `title`. */
    label?: string;
    compact?: boolean;
    /** Opt-in fit-to-window host framing (`max-height: calc(100vh - 24px)`, `max-width: 100%`, centred; DE-2 ask 9). Default `false` preserves `Z-3 / AC-23`. */
    fitToWindow?: boolean;
    labels?: Partial<DiagramSceneFigureLabels>;
    iconBindings?: import("@sentropic/diagram-canvas/diagramSceneModel").SceneIconBindings;
    strictIcons?: boolean;
    /** Selectable start parity for alternating zone depth surfaces (`0` default, `1` flipped). */
    depthParityStart?: 0 | 1;
    /** Automatic link-style legend anchor (`"right"` default; `"none"` suppresses). */
    legend?: LinkLegendAnchor;
    /** Optional custom labels for automatic link-style legend entries, keyed by `linkStyleKey(...)`. */
    legendLabels?: Readonly<Record<string, string>>;
    /** View-level category palette overrides (`category` -> palette slot, token, or CSS colour). */
    palette?: Readonly<Record<string, string>>;
    resolveGlyph?: (name: string) => DiagramGlyphPaths | undefined;
    onFoldChange?: (
      collapsed: readonly SceneOccurrenceRef[],
      change: { occurrence: SceneOccurrenceRef; collapsed: boolean },
    ) => void;
    onSelect?: (event: { entityId: string }) => void;
    /** One call per layout pass, with the engine result (warnings, refusals, orientations). */
    onLayout?: (result: LayoutResult) => void;
    onCameraChange?: (camera: DiagramSceneCamera) => void;
    layoutCache?: SceneLayoutCache;
    /** Additional collapsed sets to precompute when idle, in priority order. */
    foldPresets?: readonly (readonly SceneOccurrenceRef[])[];
    /** Fold camera transition in milliseconds. Defaults to the theme duration capped at 100 ms. Set to 0 to disable. */
    cameraTransitionMs?: number;
    contentSize?: DiagramSceneSize;
    onSizeChange?: (size: DiagramSceneSize) => void;
    /**
     * Optional editing capability (V01). Absent or `enabled: false` keeps the
     * reader read-only: no Edit control, no loader call, no editor code.
     * SSR and static markup stay identical either way.
     */
    editing?: DiagramSceneEditingCapability;
  }

  const DEFAULT_LABELS = DEFAULT_SCENE_LABELS;

  const TOKEN_MAX_DISPLAY_SCALE = "--st-component-diagramScene-maxDisplayScale";
  const TOKEN_MIN_READABLE_SCALE = "--st-component-diagramScene-minReadableScale";
  const TOKEN_TRANSITION_DURATION = "--st-component-diagramScene-transitionDuration";
  const TOKEN_EASING = "--st-foundation-motion-easing";
  const REDUCED_MOTION_QUERY = "(prefers-reduced-motion: reduce)";

  let {
    document: semanticDocument,
    view,
    registry,
    bindings,
    presentation,
    linkBridges = "off",
    authoredGeometry,
    hints,
    metrics,
    rowPack,
    targetWidth,
    portrait = $bindable(),
    foldableCards = false,
    onRouteLabels = false,
    measure = defaultCardMeasure,
    measureLines,
    collapsed,
    defaultFolds,
    title,
    label,
    compact = false,
    fitToWindow = false,
    labels,
    resolveGlyph = getDiagramGlyph,
    iconBindings,
    strictIcons = true,
    depthParityStart,
    legend,
    legendLabels,
    palette,
    onFoldChange,
    onSelect,
    onLayout,
    onCameraChange,
    layoutCache,
    foldPresets = [],
    cameraTransitionMs,
    contentSize = $bindable({ width: 0, height: 0 }),
    onSizeChange,
    editing,
    flows,
    scenario,
    defaultScenario,
    activeStep,
    defaultActiveStep,
    onStepChange,
    onScenarioChange,
    onHighlightChange,
  }: DiagramSceneFigureProps = $props();

  const ownedCache = createLayoutCache();
  let publishedSize: DiagramSceneSize | undefined;

  const strings = $derived({ ...DEFAULT_LABELS, ...labels });
  const flowOptions = $derived({ ...flows, countTemplate: strings.count });
  let flowTokens = $state.raw<FlowTokens>(DEFAULT_FLOW_TOKENS);

  /* ── editing capability (V01) and slot lifecycle (V02) ──────────── */

  // Effects never run on the server: this flag is the hydration witness that
  // gates the Edit control, so SSR and static markup stay byte-identical.
  let hydrated = $state(false);
  $effect(() => { hydrated = true; });

  // Edit is exposed only for an enabled capability whose profile matches the
  // displayed single-profile source, and only for profiles this release
  // supports. Capability claims inside diagram data are never consulted.
  const editorProfile = $derived(
    hydrated && editing?.enabled === true && semanticDocument.profileRefs.length === 1
      ? semanticDocument.profileRefs[0]
      : undefined,
  );
  const editingOffered = $derived(
    editorProfile !== undefined
    && (DIAGRAM_EDITOR_PROFILES as readonly string[]).includes(editorProfile)
    && editing?.profile === editorProfile,
  );

  // Activation state machine: idle → loading → active, with a local error
  // exit back to idle. A generation counter invalidates pending loads on
  // revocation, replacement or destruction (plan §4).
  let editorPhase = $state<"idle" | "loading" | "active">("idle");
  let editorError = $state<string>();
  let editorGeneration = 0;
  // Plain let, not $state: the attachment is an opaque external handle never
  // read in the template, and a deep reactive proxy would break #private
  // fields or this identity inside dispose().
  let editorAttachment: DiagramEditorAttachment | undefined;
  let editorSlotEl = $state<HTMLElement>();

  function disposeEditor(): void {
    const attachment = editorAttachment;
    editorAttachment = undefined;
    attachment?.dispose();
  }

  // Revocation invalidates any pending load and detaches a live editor; the
  // reader keeps working throughout.
  $effect(() => {
    if (editingOffered) return;
    editorGeneration += 1;
    if (editorPhase !== "idle") editorPhase = "idle";
    editorError = undefined;
    disposeEditor();
  });
  // Replacement invalidates too: the effect tracks the capability IDENTITY
  // (the capability object, its binding and its loader) and the displayed
  // document id, not just the offered boolean. A same-profile replacement of
  // the binding, the loader or the document revokes the previous capability
  // (plan §4: after replacement, never attaches), so any identity change bumps
  // the generation, resets the phase and disposes a live attachment. The
  // snapshot is compared by identity only and never read in the template, so
  // it stays a plain let: a $state proxy would break === comparisons.
  let editorIdentity: {
    capability: unknown;
    binding: unknown;
    load: unknown;
    documentId: unknown;
  } | undefined;
  $effect(() => {
    const next = {
      capability: editingOffered ? editing : undefined,
      binding: editingOffered ? editing?.binding : undefined,
      load: editingOffered ? editing?.load : undefined,
      documentId: semanticDocument.documentId,
    };
    const previous = editorIdentity;
    editorIdentity = next;
    if (previous === undefined) return;
    if (
      previous.capability === next.capability
      && previous.binding === next.binding
      && previous.load === next.load
      && previous.documentId === next.documentId
    ) {
      return;
    }
    editorGeneration += 1;
    if (editorPhase !== "idle") editorPhase = "idle";
    editorError = undefined;
    disposeEditor();
  });
  $effect(() => () => {
    editorGeneration += 1;
    disposeEditor();
  });

  // One loader call per activation: a pending load swallows further clicks.
  function requestEdit(): void {
    if (!editingOffered || editing === undefined || editorPhase !== "idle") return;
    const capability = editing;
    const profile = capability.profile;
    const generation = ++editorGeneration;
    editorPhase = "loading";
    editorError = undefined;
    void capability.load(profile).then(
      (loaded) => {
        // A slow import that resolves after revocation or destruction never attaches.
        if (generation !== editorGeneration || editorPhase !== "loading") return;
        if (loaded === null || typeof loaded !== "object" || typeof loaded.attach !== "function") {
          editorPhase = "idle";
          editorError = "the editor entry resolved without an attach function";
          return;
        }
        const slot = editorSlotEl;
        if (slot === undefined) {
          editorPhase = "idle";
          editorError = "the editor slot is unavailable";
          return;
        }
        // A synchronous throw from attach must not bypass the rejection handler:
        // it would leave the phase stuck at "loading" forever. Catch it and
        // exit to idle with a local error like an asynchronous failure.
        let attachment: DiagramEditorAttachment | void;
        try {
          attachment = loaded.attach(slot, {
            binding: capability.binding,
            profile,
            viewport: viewportEl,
            figure: figureEl,
            getCamera,
          });
        } catch (reason: unknown) {
          if (generation !== editorGeneration) return;
          editorPhase = "idle";
          editorError = reason instanceof Error ? reason.message : String(reason);
          return;
        }
        editorAttachment = attachment ?? undefined;
        editorPhase = "active";
      },
      (reason: unknown) => {
        if (generation !== editorGeneration) return;
        editorPhase = "idle";
        editorError = reason instanceof Error ? reason.message : String(reason);
      },
    );
  }

  // Done releases the editor and returns focus to the Edit control (plan §4).
  function finishEdit(): void {
    if (editorPhase !== "active") return;
    editorGeneration += 1;
    editorPhase = "idle";
    disposeEditor();
    // The Edit control re-renders with the phase change: focus after the flush.
    void tick().then(() => {
      figureEl?.querySelector<HTMLButtonElement>(".st-diagramSceneFigure-edit")?.focus({ preventScroll: true });
    });
  }

  /* ── fold state and layout ─────────────────────────────────────── */

  let foldState = $state.raw<readonly SceneOccurrenceRef[]>(
    untrack(() => defaultFolds ?? collapsedOccurrencesOf(view)),
  );
  const collapsedNow = $derived(collapsed ?? foldState);
  const arrowInstance = $props.id();
  const arrowId = "diagram-arrow-" + arrowInstance;
  const markerIds = connectorMarkerIds(arrowId);
  const maskId = "diagram-connector-mask-" + arrowInstance;
  let browserMeasure = $state.raw<CardLineMeasure>();
  let frameWidth = $state<number>();
  /** DS-1: the phone column width the Portrait 9:16 mode lays the scene out at. */
  const PORTRAIT_LAYOUT_WIDTH = 390;
  function compactPortraitHints<H extends LayoutHints | undefined>(h: H): H {
    if (h == null || h.composition === undefined) return h;
    const { composition, ...rest } = h;
    // Preserve the authored band reading order when dropping the wide grid so
    // stacked portrait zones stay top-to-bottom instead of sorting alphabetically.
    if (rest.rootOrder === undefined && Array.isArray(composition.grids?.root?.transverse_bands)) {
      const bandOrder = composition.grids.root.transverse_bands.flatMap((band) => band.items);
      if (bandOrder.length > 0) {
        return { ...rest, rootOrder: bandOrder } as unknown as H;
      }
    }
    return rest as H;
  }
  const isFlowScene = $derived(semanticDocument.profileRefs.length === 1 && (semanticDocument.profileRefs[0] === "process@1" || semanticDocument.profileRefs[0] === "dataflow@1" || semanticDocument.profileRefs[0] === "state@1"));
  // sequence@1 is a time-space matrix, not a card scene: it paints its own SVG
  // from the shared geometry so the live host and renderSceneSvg stay identical.
  const isSequence = $derived(semanticDocument.profileRefs.length === 1 && semanticDocument.profileRefs[0] === "sequence@1");
  // Flow, lifecycle and sequence drawings are authored at their reading size:
  // the camera never enlarges them, and the frame takes the drawing's height
  // instead of the fixed card-scene aspect ratio.
  const ownsFrameHeight = $derived(isFlowScene || isSequence);
  // archimate@2 paints the Sparx notation at the static path's scale bounds.
  const archimateScene = $derived(isArchimateDocument(semanticDocument));
  // DS-1: flow, sequence and ERD scenes size their own layout (process column
  // pin, time-space matrix, phone panel plan). ArchiMate scenes participate in
  // Portrait 9:16 just like generic card scenes.
  const selfSizedScene = $derived(isFlowScene || isSequence
    || (semanticDocument.profileRefs.length === 1 && semanticDocument.profileRefs[0] === "erd@1"));
  // DS-1: the portrait mode defaults on for a narrow frame (<= 480 px) only
  // when the host opted into the Portrait 9:16 control (`labels.portrait`),
  // has not pinned a targetWidth, and has not authored a composition. The
  // explicit `portrait` prop (and toolbar toggle) overrides either way.
  const portraitActive = $derived(portrait ?? (strings.portrait !== undefined && targetWidth === undefined && !selfSizedScene
    && hints?.composition === undefined
    && frameWidth !== undefined && isNarrowLayoutWidth(frameWidth, semanticDocument.profileRefs)));
  // DS-1: Portrait 9:16 stacks zones vertically (drops wide composition grid)
  // while keeping card anatomy, sizes and aspect ratio IDENTICAL to wide.
  const effectivePresentation = $derived(presentation);
  const effectiveHints = $derived(portraitActive ? compactPortraitHints(hints) : hints);
  const architecture = $derived(architectureLinks(semanticDocument, view, effectiveHints, effectivePresentation));
  const layoutWidth = $derived(portraitActive
    ? PORTRAIT_LAYOUT_WIDTH
    : targetWidth ?? (effectiveHints?.composition === undefined
      && frameWidth !== undefined && isNarrowLayoutWidth(frameWidth, semanticDocument.profileRefs) ? frameWidth : undefined));
  const effectiveMeasure = $derived(sceneCardMeasure(measure === defaultCardMeasure ? browserMeasure ?? measure : measure));
  let tokenMetrics = $state.raw<Partial<LayoutMetrics>>({});
  const effectiveMetrics = $derived({ ...tokenMetrics, ...metrics });
  const lineMeasurer = $derived<LineMeasurer>(measureLines ?? cardLineMeasurer(effectiveMeasure));
  function measureForCard(folded: boolean): CardLineMeasure {
    return measureLines === undefined ? effectiveMeasure : cardMeasureFromLines(measureLines, folded, effectiveMeasure);
  }
  const r7Mode = $derived(architecture || isR7ConnectorPresentation(effectivePresentation, view, semanticDocument));
  let maxDisplayScale = $state<number>();
  let minReadableScale = $state<number>();
  const effectiveMaxDisplayScale = $derived(ownsFrameHeight ? 1 : archimateScene ? ARCHIMATE_MAX_DISPLAY_SCALE : maxDisplayScale);
  const effectiveMinReadableScale = $derived(archimateScene ? ARCHIMATE_MIN_READABLE_SCALE : minReadableScale);

  const narrow = $derived(isNarrowLayoutWidth(layoutWidth ?? DEFAULT_SCENE_TARGET_WIDTH));
  const portraitScale = $derived(narrow && effectiveHints?.composition === undefined
    ? resolveMinReadableScale(effectiveMinReadableScale, effectiveMaxDisplayScale)
    : undefined);

  const layoutKeys = $derived([
    semanticDocument,
    semanticDocument.revision,
    view,
    effectivePresentation,
    supportsAuthoredGeometry && JSON.stringify(authoredGeometry ?? null),
    JSON.stringify(effectiveHints ?? null),
    JSON.stringify(effectiveMetrics),
    JSON.stringify(rowPack ?? null),
    layoutWidth,
    portraitActive,
    foldableCards,
    portraitScale,
    lineMeasurer,
    lineMeasurer.version,
    JSON.stringify(flowOptions),
    JSON.stringify(flowTokens),
    iconBindings,
    strictIcons,
    depthParityStart,
    registry,
    resolveGlyph,
    bindings,
    legend,
    strings.legend,
    strings.memberCount?.one,
    strings.memberCount?.other,
    legendLabels,
    palette,
  ]);

  const layoutInput = $derived<SceneLayoutInput>({
    cache: layoutCache ?? ownedCache,
    document: semanticDocument,
    ...(view === undefined ? {} : { view }),
    registry,
    flows: flowOptions,
    flowTokens,
    ...(bindings === undefined ? {} : { bindings }),
    presentation: effectivePresentation,
    ...(iconBindings === undefined ? {} : { iconBindings }),
    strictIcons,
    ...(depthParityStart === undefined ? {} : { depthParityStart }),
    resolveGlyph: resolveGlyph as typeof getDiagramGlyph,
    measureLines: lineMeasurer,
    collapsed: collapsedNow,
    ...(supportsAuthoredGeometry && authoredGeometry !== undefined ? { authoredGeometry } : {}),
    ...(effectiveHints === undefined ? {} : { hints: effectiveHints }),
    ...(legend === undefined ? {} : { legend }),
    ...(strings.legend === undefined ? {} : { legendTitle: strings.legend }),
    ...(strings.memberCount === undefined ? {} : { memberCount: strings.memberCount }),
    ...(legendLabels === undefined ? {} : { legendLabels }),
    ...(palette === undefined ? {} : { palette }),
    metrics: effectiveMetrics,
    ...(rowPack === undefined ? {} : { rowPack }),
    ...(layoutWidth === undefined ? {} : { targetWidth: layoutWidth }),
    ...(portraitActive ? { compactPortrait: true } : {}),
    ...(foldableCards ? { foldableCards: true } : {}),
    ...(portraitScale === undefined ? {} : { minReadableScale: portraitScale }),
  });

  let layoutRevision = $state(0);
  const liveLayout = createLiveFoldLayout(
    layoutScene,
    () => new Worker(new URL("./diagramLayout.worker.js", import.meta.url), { type: "module" }) as unknown as ReturnType<Parameters<typeof createLiveFoldLayout>[1]>,
    (run, continuation) => {
      const idle = continuation ? undefined : window.requestIdleCallback?.(run, { timeout: 500 });
      if (idle !== undefined) return () => window.cancelIdleCallback(idle);
      const timer = setTimeout(run, continuation ? 0 : 40);
      return () => clearTimeout(timer);
    },
    () => { layoutRevision += 1; },
    data => $state.snapshot(data) as typeof data,
  );
  $effect(() => {
    if (typeof Worker !== "undefined") untrack(() => liveLayout.start());
    return () => liveLayout.dispose();
  });
  const layoutPass = $derived.by(() => {
    void layoutRevision;
    // Returning to a fold restores its original orientation and camera fit.
    return liveLayout.read(layoutInput, layoutKeys, true);
  });
  const layoutResult = $derived(layoutPass.result);
  $effect(() => {
    if (!layoutPass.pending) liveLayout.prewarm(layoutInput, foldPresets, true);
  });

  const narrowCardsFit = $derived(layoutResult.status === "laid-out" && layoutResult.fit.narrowCards === true);
  const narrowLayout = $derived(narrowCardsFit || (layoutResult.status === "laid-out" && layoutResult.fit.erdPhone === true));

  let viewWidth = $state<number>();
  let windowHeight = $state<number>();
  let measuredFrameHeight = $state<number>();
  let controlsHeight = $state(0);
  let scrollbarHeight = $state(0);
  let viewAll = $state(false);
  let nativeFullscreen = $state(false);
  let fallbackFullscreen = $state(false);
  const fullscreen = $derived(nativeFullscreen || fallbackFullscreen);
  const fullscreenMode = $derived<"native" | "fallback" | undefined>(
    nativeFullscreen ? "native" : fallbackFullscreen ? "fallback" : undefined,
  );
  const fullscreenViewHeight = $derived(
    fullscreen
      ? measuredFrameHeight !== undefined && measuredFrameHeight > 0
        ? measuredFrameHeight
        : windowHeight !== undefined
          ? Math.max(0, windowHeight - controlsHeight)
          : undefined
      : undefined,
  );
  // §6.1/§9: a plan commits the scale it routed at (`fit.erdScale`). The camera
  // starts there — the fit of a planned scene is its plan scale, not a rescale of
  // the painted bounds — and the range is only ever widened, never narrowed: the
  // committed scale is the default request, any later user zoom replaces it, a
  // reset returns to it, and « Tout voir » / fullscreen keep their own fit.
  const committedScale = $derived(!viewAll && !fullscreen && layoutResult.status === "laid-out"
    ? layoutResult.fit.erdScale
    : undefined);
  // A committed scale above the display cap widens the cap instead of being
  // clamped away: the camera paints the plan at the scale it routed.
  const cameraMaxScale = $derived(committedScale !== undefined
    && (effectiveMaxDisplayScale === undefined || effectiveMaxDisplayScale < committedScale)
    ? committedScale
    : effectiveMaxDisplayScale);
  const sceneFitInput = $derived({
    // Before the frame is measured (server render, hidden mount) the fit
    // box is the nominal 16:9 box of the layout target width.
    viewWidth: frameWidth ?? targetWidth ?? DEFAULT_SCENE_TARGET_WIDTH,
    windowHeight: windowHeight ?? Number.POSITIVE_INFINITY,
    architecture,
    ...(narrowCardsFit ? { portrait: true } : narrowLayout ? { narrowFrame: true } : {}),
    ...(fullscreenViewHeight === undefined ? {} : { viewHeight: fullscreenViewHeight }),
    ...(viewAll ? { unconstrained: true } : {}),
    ...(cameraMaxScale === undefined ? {} : { maxDisplayScale: cameraMaxScale }),
    ...(effectiveMinReadableScale === undefined ? {} : { minReadableScale: effectiveMinReadableScale }),
    ...(fitToWindow ? { fitToWindow: true } : {}),
  });

  // Defect B (rapport fixe): r7 scenes resolve heads, label clearances and
  // cutouts at the actual paint zoom (same helper as the static SVG target),
  // so live and static paint the same world-unit geometry. v1 and flow
  // scenes keep the reference sizing.
  const scene = $derived<SceneModel | undefined>(
    layoutResult.status === "laid-out"
      ? resolveSceneAtPaintZoom(layoutResult, {
          document: semanticDocument,
          ...(view === undefined ? {} : { view }),
          presentation: effectivePresentation,
          ...(portraitActive ? { compactPortrait: true } : {}),
          ...(foldableCards ? { foldableCards: true } : {}),
          ...(onRouteLabels || portraitActive ? { onRouteLabels: true } : {}),
      ...(iconBindings === undefined ? {} : { iconBindings }),
      strictIcons,
      ...(depthParityStart === undefined ? {} : { depthParityStart }),
      ...(legend === undefined ? {} : { legend }),
      ...(strings.legend === undefined ? {} : { legendTitle: strings.legend }),
      ...(strings.memberCount === undefined ? {} : { memberCount: strings.memberCount }),
      ...(legendLabels === undefined ? {} : { legendLabels }),
      ...(palette === undefined ? {} : { palette }),
      resolveGlyph,
          measureLines: lineMeasurer,
          flows: flowOptions,
          metrics: effectiveMetrics,
        }, { ...sceneFitInput }, isFlowScene)
      : undefined,
  );
  const sceneRects = $derived<ReadonlyMap<string, Rect>>(scene === undefined ? new Map() : rectsOf(scene));

  /* Logical flow state never participates in layout or scene resolution. */
  let flowLocal = $state.raw<FlowState>(untrack(() => ({ ...INITIAL_FLOW_STATE,
    selection: defaultActiveStep === undefined ? null : { kind: "step", relation: defaultActiveStep },
    ...(defaultScenario === undefined ? {} : { scenario: defaultScenario }),
  })));
  const flowState = $derived.by<FlowState>(() => {
    const { scenario: _localScenario, ...rest } = flowLocal;
    const filter = scenario === undefined ? flowLocal.scenario : scenario ?? undefined;
    return { ...rest,
      selection: activeStep === undefined ? flowLocal.selection : activeStep === null ? null : { kind: "step", relation: activeStep },
      ...(filter === undefined ? {} : { scenario: filter }),
    };
  });
  const flowHighlight = $derived(scene === undefined ? undefined : highlightOf(scene, flowState));
  const flowEffective = $derived(scene === undefined ? null : effectiveTarget(scene, flowState));
  const flowSteps = $derived(scene === undefined ? [] : stepsOf(scene));
  let flowAnnouncement = $state("");
  let pendingNavigation = $state<string>();
  let badgeCursor = $state<string>();
  let nodeCursor = $state<string>();
  const selectedVisible = $derived(scene === undefined ? null : visibleOf(scene, flowState.selection));
  const selectedBadge = $derived(scene?.badges.find((badge) => JSON.stringify(badge.target) === JSON.stringify(selectedVisible))?.id);
  const badgeTab = $derived(scene?.badges.some((b) => b.id === badgeCursor) ? badgeCursor : selectedBadge ?? scene?.badges[0]?.id);
  const nodeTab = $derived(scene?.nodeTargets.some((n) => n.occurrence === nodeCursor) ? nodeCursor : selectedVisible?.kind === "box" && scene?.nodeTargets.some((n) => n.occurrence === selectedVisible.occurrence) ? selectedVisible.occurrence : scene?.nodeTargets[0]?.occurrence);
  const stateOf = (id: string) => flowHighlight === undefined ? undefined : flowStateOf(flowHighlight, id);
  const descriptionId = (group: string, id: string) => `${hostId}-${group}-${encodeURIComponent(id)}`;
  const hostId = arrowInstance;
  const flowDescription = (target: Visible) => scene === undefined ? "" : describeTarget(scene, target, strings as FlowStrings);
  const boxTarget = (occurrence: string): Visible => ({ kind: "box", occurrence });
  function dispatchFlow(action: FlowAction): void {
    if (scene === undefined || flowSteps.length === 0) return;
    const before = flowEffective;
    const change = reduce(scene, flowState, action);
    let next = change.state;
    if (activeStep !== undefined && change.emit.includes("step")) next = { ...next, selection: flowState.selection };
    if (scenario !== undefined && change.emit.includes("scenario")) {
      const { scenario: _nextFilter, ...rest } = next;
      next = { ...rest, ...(flowState.scenario === undefined ? {} : { scenario: flowState.scenario }) };
    }
    flowLocal = next;
    if (change.emit.includes("step")) onStepChange?.(stepChange(scene, change.state.selection));
    if (change.emit.includes("scenario")) onScenarioChange?.(change.state.scenario ?? null);
    const displayed = effectiveTarget(scene, next);
    if (JSON.stringify(displayed) !== JSON.stringify(before)) onHighlightChange?.(displayed);
    if (["next", "previous", "first", "last"].includes(action.type) && change.emit.includes("step")) {
      if (activeStep === undefined) flowAnnouncement = announce(scene, next, strings);
      else pendingNavigation = change.state.selection?.kind === "step" ? change.state.selection.relation : undefined;
    } else if (change.emit.includes("step")) pendingNavigation = undefined;
    if (change.emit.includes("step") && activeStep === undefined) {
      badgeCursor = undefined; nodeCursor = undefined;

    }
  }
  $effect(() => {
    if (scene !== undefined && pendingNavigation !== undefined && flowState.selection?.kind === "step" && flowState.selection.relation === pendingNavigation) {
      flowAnnouncement = announce(scene, flowState, strings);
      pendingNavigation = undefined;
    }
  });
  function scrollFlowSelection(): void {
    if (scene === undefined || viewportEl === undefined) return;
    const target = visibleOf(scene, flowState.selection);
    const occurrence = target?.kind === "bundle" ? scene.edges.find((e) => e.bundle?.id === target.id)?.occurrence : target?.occurrence;
    const points = scene.edges.find((edge) => edge.occurrence === occurrence)?.points;
    const routeBox = points === undefined || points.length === 0 ? undefined : { x: Math.min(...points.map((p) => p.x)), y: Math.min(...points.map((p) => p.y)), width: Math.max(...points.map((p) => p.x)) - Math.min(...points.map((p) => p.x)), height: Math.max(...points.map((p) => p.y)) - Math.min(...points.map((p) => p.y)) };
    const box = scene.badges.find((b) => b.occurrence === occurrence)?.box ?? scene.nodes.find((n) => n.occurrence === occurrence)?.rect ?? routeBox;
    if (box === undefined) return;
    const left = box.x * zoom + placement.translateX, top = box.y * zoom + placement.translateY;
    if (left < viewportEl.scrollLeft) viewportEl.scrollLeft = left;
    else if (left + box.width * zoom > viewportEl.scrollLeft + viewportEl.clientWidth) viewportEl.scrollLeft = left + box.width * zoom - viewportEl.clientWidth;
    if (top < viewportEl.scrollTop) viewportEl.scrollTop = top;
    else if (top + box.height * zoom > viewportEl.scrollTop + viewportEl.clientHeight) viewportEl.scrollTop = top + box.height * zoom - viewportEl.clientHeight;
  }
  function targetAt(element: EventTarget | null): Visible | null {
    if (!(element instanceof Element) || scene === undefined) return null;
    const target = element.closest<HTMLElement>("[data-flow-badge],[data-flow-node],[data-flow-hit],[data-scene-occurrence]");
    if (target === null) return null;
    const badge = target.dataset["flowBadge"];
    if (badge !== undefined) return scene.badges.find((b) => b.id === badge)?.target ?? null;
    const edge = scene.edges.find((e) => e.occurrence === target.dataset["flowHit"]);
    if (edge !== undefined) return edge.bundle === undefined ? { kind: "edge", occurrence: edge.occurrence } : { kind: "bundle", id: edge.bundle.id };
    const node = target.dataset["flowNode"] ?? target.dataset["sceneOccurrence"];
    return node !== undefined && scene.nodeTargets.some((n) => n.occurrence === node) ? boxTarget(node) : null;
  }
  function flowPointer(event: PointerEvent, leaving: boolean): void {
    dispatchFlow({ type: "hover", target: targetAt(leaving ? event.relatedTarget : event.target) });
  }
  function flowFocus(event: FocusEvent, leaving: boolean): void {
    dispatchFlow({ type: "focus", target: targetAt(leaving ? event.relatedTarget : event.target) });
  }
  function flowClick(event: MouseEvent): void {
    if (suppressFlowClick) { suppressFlowClick = false; return; }
    const element = event.target as Element;
    if (element.closest("button[aria-expanded],input,select,textarea,a,[contenteditable=true]")) return;
    const target = targetAt(event.target);
    if (target !== null) {
      // Cards/zones dispatch through their existing onSelect callback below.
      if (element.closest("[data-flow-badge],[data-flow-node],[data-flow-hit]")) dispatchFlow({ type: "activate", target });
    } else if (!element.closest("button")) dispatchFlow({ type: "escape" });
  }
  function flowClickCapture(event: MouseEvent): void {
    if (flowSteps.length === 0) return;
    if (event.detail === 0) suppressFlowClick = false;
    if (suppressFlowClick) { suppressFlowClick = false; event.stopPropagation(); event.preventDefault(); return; }
    const toggle = (event.target as Element).closest("button[aria-expanded]");
    const occurrence = toggle?.closest<HTMLElement>("[data-scene-occurrence]")?.dataset["sceneOccurrence"];
    const node = scene?.nodes.find((entry) => entry.occurrence === occurrence);
    if (node !== undefined) { event.stopPropagation(); toggleFold(node); }
  }
  function selectNode(node: SceneNodeModel, event: { entityId: string }): void {
    if (suppressFlowClick) { suppressFlowClick = false; return; }
    dispatchFlow({ type: "activate", target: boxTarget(node.occurrence) });
    onSelect?.(event);
  }
  function roveFlow(event: KeyboardEvent): boolean {
    const target = event.target as HTMLElement;
    const group = target.dataset["flowBadge"] !== undefined ? "flowBadge" : target.dataset["flowNode"] !== undefined ? "flowNode" : undefined;
    if (group === undefined || !["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Home", "End"].includes(event.key)) return false;
    const candidates = [...(viewportEl?.querySelectorAll<HTMLElement>(group === "flowBadge" ? "[data-flow-badge]" : "[data-flow-node]") ?? [])];
    const current = candidates.indexOf(target);
    const index = event.key === "Home" ? 0 : event.key === "End" ? candidates.length - 1 : Math.max(0, Math.min(candidates.length - 1, current + (["ArrowLeft", "ArrowUp"].includes(event.key) ? -1 : 1)));
    const next = candidates[index];
    if (next !== undefined) { if (group === "flowBadge") badgeCursor = next.dataset[group]; else nodeCursor = next.dataset[group]; next.focus(); }
    event.preventDefault(); return true;
  }
  let scrollIdentity: string | undefined;
  $effect(() => {
    const identity = JSON.stringify([flowState.selection,selectedVisible]);
    if (scrollIdentity !== undefined && scrollIdentity !== identity) {
      badgeCursor = undefined; nodeCursor = undefined;
      void tick().then(scrollFlowSelection);
    }
    scrollIdentity = identity;
  });
  let previousFlowScene: SceneModel | undefined;
  let removedSelection: string | undefined;
  $effect.pre(() => {
    const current = scene;
    untrack(() => {
      if (current === undefined) return;
      if (previousFlowScene !== undefined && previousFlowScene !== current) {
        const focused = viewportEl?.ownerDocument.activeElement as HTMLElement | null;
        const group = focused?.hasAttribute("data-flow-badge") ? "[data-flow-badge]" : focused?.hasAttribute("data-flow-node") ? "[data-flow-node]" : undefined;
        if (group !== undefined) void tick().then(() => { if (focused !== null && !focused.isConnected) (viewportEl?.querySelector<HTMLElement>(`${group}[tabindex="0"]`) ?? viewportEl)?.focus({ preventScroll: true }); });
        const before = flowState;
        const repaired = reduce(current, before, { type: "repair" });
        flowLocal = { ...repaired.state, selection: activeStep === undefined ? repaired.state.selection : before.selection };
        if (before.selection?.kind === "step" && repaired.state.selection === null && removedSelection !== before.selection.relation) {
          removedSelection = before.selection.relation;
          if (activeStep === undefined) flowLocal = repaired.state;
          onStepChange?.(null);
        } else if (repaired.state.selection !== null) removedSelection = undefined;
      }
      previousFlowScene = current;
    });
  });

  $effect(() => {
    const result = layoutResult;
    untrack(() => onLayout?.(result));
  });

  $effect(() => {
    const size = sceneContentSize(layoutResult);
    if (publishedSize?.width === size.width && publishedSize?.height === size.height) return;
    publishedSize = size;
    contentSize = size;
    untrack(() => onSizeChange?.(size));
  });

  /* ── measured frame and tokens (client only) ───────────────────── */

  let figureEl = $state<HTMLElement>();
  let controlsEl = $state<HTMLElement>();
  let frameEl = $state<HTMLElement>();
  let viewportEl = $state<HTMLElement>();
  $effect(() => {
    const filter = flowState.scenario;
    if (scenario !== undefined) {
      const select = frameEl?.parentElement?.querySelector<HTMLSelectElement>(".st-diagramSceneFigure-flowNavigator select");
      if (select !== undefined && select !== null) select.value = filter === undefined ? "all" : `scenario:${filter}`;
    }
  });
  let renderedBounds = $state.raw<{ scene: SceneModel; bounds: Rect; scale: number }>();
  const cameraBounds = $derived(renderedBounds?.scene === scene ? renderedBounds?.bounds : scene?.bounds);
  // `zoom` is the scale the world is painted at: the fit is quantised once,
  // in `sceneFit`, and printed as it is, so painted rects divide back by it.
  // The first read of a scene fits; a later one refits only when it differs
  // from that read by more than the measurement granularity at the minimum
  // scale of the two reads. A read that comes back as the model bounds is a
  // read like any other: it replaces an earlier, larger one, and the next one
  // is compared to it. A fold transition paints interpolated rectangles and
  // fading layers: no read happens while it runs, one happens when it settles.
  function readRenderedBounds(): void {
    if (frameEl === undefined || scene === undefined || animating) return;
    const readScale = committedWorldScale(frameEl, zoom);
    const strokeFloor = Math.min(DEFAULT_MIN_READABLE_SCALE, fit.minZoom, readScale);
    const bounds = measureRenderedBounds(frameEl, scene.bounds, zoom, strokeFloor);
    const previous = renderedBounds?.scene === scene ? renderedBounds : undefined;
    const toleranceScale = previous === undefined ? readScale : Math.min(previous.scale, readScale);
    if (bounds === undefined || !shouldRefitRenderedBounds(previous?.bounds, bounds, toleranceScale)) return;
    renderedBounds = { scene, bounds, scale: readScale };
  }
  $effect(() => {
    const current = scene;
    if (current === undefined || animating) return;
    let active = true;
    void tick().then(() => { if (active && scene === current) readRenderedBounds(); });
    return () => { active = false; };
  });

  $effect(() => {
    const element = frameEl;
    const current = scene;
    if (element === undefined || current === undefined || browserMeasure !== undefined) return;
    let active = true;
    void document.fonts?.ready.then(() => { if (active) refitForFonts(); });
    return () => { active = false; };
  });

  function tokenValue(name: string, style?: CSSStyleDeclaration): string | undefined {
    if (frameEl === undefined) return undefined;
    const value = (style ?? getComputedStyle(frameEl)).getPropertyValue(name).trim();
    return value === "" ? undefined : value;
  }

  function lengthTokenValue(
    name: string,
    style?: CSSStyleDeclaration,
    context?: { readonly rootFontSize?: number; readonly elementFontSize?: number },
  ): number | undefined {
    if (frameEl === undefined) return undefined;
    const raw = tokenValue(name, style);
    if (raw === undefined) return undefined;
    const resolvedContext = context ?? (() => {
      const docEl = frameEl.ownerDocument?.documentElement;
      const rootFontSize = docEl ? parseFloat(getComputedStyle(docEl).fontSize) : Number.NaN;
      const elementFontSize = parseFloat((style ?? getComputedStyle(frameEl)).fontSize);
      return { rootFontSize, elementFontSize };
    })();
    const parsed = parseCssLengthPx(raw, resolvedContext);
    if (parsed !== undefined || !/^(calc|min|max|clamp)\(/i.test(raw)) return parsed;
    const probe = frameEl.ownerDocument.createElement("span");
    probe.style.cssText = "position:absolute;visibility:hidden;pointer-events:none";
    probe.style.fontSize = raw;
    if (probe.style.fontSize === "") return undefined;
    frameEl.appendChild(probe);
    try {
      return parseCssLengthPx(getComputedStyle(probe).fontSize, resolvedContext);
    } finally {
      probe.remove();
    }
  }

  // A user zoom lasts until the next resize, fold or font load.
  let requestedZoom = $state<number>();
  let fittedFonts: Promise<FontFaceSet> | undefined;

  function resetToFit(): void {
    requestedZoom = undefined;
    const element = viewportEl;
    if (element === undefined) return;
    void tick().then(() => {
      element.scrollLeft = 0;
      element.scrollTop = 0;
    });
  }

  function refitForFonts(): void {
    const ready = document.fonts?.ready;
    const useBrowserMeasure = measureLines === undefined && measure === defaultCardMeasure;
    if (frameEl === undefined || scene === undefined) return;
    const fontsChanged = ready !== fittedFonts;
    if (!fontsChanged && (!useBrowserMeasure || browserMeasure !== undefined)) return;
    fittedFonts = ready;
    // A later scene can supply a card to measure within the same font load.
    if (useBrowserMeasure) {
      browserMeasure = measureRenderedSceneFont(frameEl, scene, effectiveMeasure);
    }
    if (fontsChanged) resetToFit();
    else if (browserMeasure === undefined) return;
    void tick().then(readRenderedBounds);
  }

  // m3: camera tokens are re-read on every measure and before every camera
  // input, so a post-mount theme change applies without waiting for a resize.
  function readCameraTokens(): void {
    const style = frameEl === undefined ? undefined : getComputedStyle(frameEl);
    const values: Record<string, number> = {};
    const baseKeys = ["gapMin","gapMinBlock","gapBase","gapBaseBlock","trackSpacing","trackSpacingBlock","labelBand","gapMax","bundleLabelMaxWidth"];
    const r7Keys = ["zoneGutter","routeSpacing","routeBorderClearance","edgeCornerRadius","linkStrokeWidth","linkRelatedStrokeWidth","linkEmphasisStrokeWidth"];
    (r7Mode ? r7Keys : baseKeys).push("containerPadding");
    for (const key of baseKeys) {
      const value = parseFloat(tokenValue("--st-component-diagramScene-" + key, style) ?? "");
      if (Number.isFinite(value)) values[key] = value;
    }
    const labelMargin = parseFloat(tokenValue("--st-component-diagramScene-labelPadding", style) ?? "");
    if (Number.isFinite(labelMargin)) values.labelMargin = labelMargin;
    if (r7Mode && frameEl !== undefined) {
      const docEl = frameEl.ownerDocument?.documentElement;
      const rootFontSize = docEl ? parseFloat(getComputedStyle(docEl).fontSize) : Number.NaN;
      const elementFontSize = parseFloat((style ?? getComputedStyle(frameEl)).fontSize);
      const lengthContext = { rootFontSize, elementFontSize };
      for (const key of r7Keys) {
        const value = lengthTokenValue("--st-component-diagramScene-" + key, style, lengthContext);
        if (value !== undefined && Number.isFinite(value)) values[key] = value;
      }
      const edgeLabelSize = resolveEdgeLabelSizeToken(
        lengthTokenValue("--st-component-diagramScene-edgeLabelSize", style, lengthContext),
        lengthTokenValue("--st-component-diagramScene-edgeLabelFontSize", style, lengthContext),
      );
      if (edgeLabelSize !== undefined) values.edgeLabelSize = edgeLabelSize;
    }

    if (JSON.stringify(values) !== JSON.stringify(tokenMetrics)) {
      ownedCache.clear();
      tokenMetrics = values;
    }
    const nextTokens = { ...DEFAULT_FLOW_TOKENS };
    for (const name of Object.keys(nextTokens) as (keyof FlowTokens)[]) {
      const value = tokenValue(`--st-component-diagramScene-${name}`, style);
      if (name === "flowArrowPath") { if (value?.trim()) nextTokens.flowArrowPath = value.trim(); }
      else { const number = parseScale(value); if (number !== undefined) (nextTokens as unknown as Record<string, number>)[name] = number; }
    }
    if (JSON.stringify(nextTokens) !== JSON.stringify(flowTokens)) flowTokens = nextTokens;
    maxDisplayScale = parseScale(tokenValue(TOKEN_MAX_DISPLAY_SCALE, style));
    minReadableScale = parseScale(tokenValue(TOKEN_MIN_READABLE_SCALE, style));
  }

  $effect(() => {
    void r7Mode;
    untrack(readCameraTokens);
  });

  let previousFrameHeight: number | undefined;
  let previousViewportHeight = 0;

  function measureFrame(resize = false): void {
    if (frameEl === undefined) return;
    const rawWidth = frameEl.clientWidth;
    const width = rawWidth > 0
      ? rawWidth
      : fullscreen && window.innerWidth > 0
        ? window.innerWidth
        : undefined;
    const frameHeight = frameEl.clientHeight;
    const viewportOuterHeight = viewportEl?.offsetHeight ?? 0;
    // The frame can grow with its viewport when a scrollbar appears.
    // Refit when the frame height changes independently of that growth.
    const frameHeightChanged = previousFrameHeight !== undefined
      && frameHeight !== previousFrameHeight
      && frameHeight - previousFrameHeight !== viewportOuterHeight - previousViewportHeight;
    previousFrameHeight = frameHeight;
    previousViewportHeight = viewportOuterHeight;
    const height = window.innerHeight > 0 ? window.innerHeight : undefined;
    const refit = resize || width !== frameWidth || frameHeightChanged || height !== windowHeight;
    frameWidth = width;
    measuredFrameHeight = frameHeight > 0 ? frameHeight : undefined;
    controlsHeight = controlsEl?.offsetHeight ?? 0;
    viewWidth = viewportEl?.clientWidth || width;
    scrollbarHeight = viewportOuterHeight - (viewportEl?.clientHeight ?? 0);
    windowHeight = height;
    readCameraTokens();
    if (refit) {
      resetToFit();
      void tick().then(readRenderedBounds);
    }
  }

  $effect(() => {
    const element = frameEl;
    if (element === undefined) return;
    untrack(() => measureFrame());
    const doc = element.ownerDocument;
    const onResize = (): void => measureFrame(true);
    const onFullscreenChange = (): void => {
      const active = figureEl !== undefined && doc.fullscreenElement === figureEl;
      if (active !== nativeFullscreen) {
        if (renderedBounds !== undefined && renderedBounds.scale < DEFAULT_MIN_READABLE_SCALE) renderedBounds = undefined;
        nativeFullscreen = active;
        if (active) fallbackFullscreen = false;
        void tick().then(() => measureFrame(true));
      }
    };
    const fonts = doc.fonts;
    window.addEventListener("resize", onResize);
    doc.addEventListener("fullscreenchange", onFullscreenChange);
    fonts?.addEventListener?.("loadingdone", refitForFonts);
    const observer = typeof ResizeObserver === "undefined" ? undefined : new ResizeObserver(() => measureFrame());
    observer?.observe(element);
    if (viewportEl !== undefined) observer?.observe(viewportEl);
    return () => {
      window.removeEventListener("resize", onResize);
      doc.removeEventListener("fullscreenchange", onFullscreenChange);
      fonts?.removeEventListener?.("loadingdone", refitForFonts);
      observer?.disconnect();
      if (figureEl !== undefined && doc.fullscreenElement === figureEl && typeof doc.exitFullscreen === "function") {
        try { void doc.exitFullscreen()?.catch?.(() => undefined); } catch { /* ignore */ }
      }
    };
  });

  /* ── camera (Z-1–Z-8) ──────────────────────────────────────────── */

  const measured = $derived(frameWidth !== undefined && windowHeight !== undefined);
  const portraitFullHeight = $derived(portraitActive && !fullscreen && !fitToWindow && !viewAll && cameraBounds !== undefined && cameraBounds.width > 0);
  const fitInput = $derived({
    ...(cameraBounds === undefined ? {} : { bounds: cameraBounds }),
    ...sceneFitInput,
    ...(portraitFullHeight && cameraBounds !== undefined
      ? {
          fitFullWidth: true,
          viewHeight: Math.ceil((cameraBounds.height * Math.min(effectiveMaxDisplayScale ?? 0.62, (sceneFitInput.viewWidth - 2) / cameraBounds.width) + 2) * 64) / 64,
        }
      : ownsFrameHeight && !fullscreen && !fitToWindow && !viewAll && cameraBounds !== undefined
        ? { viewHeight: Math.max(1, cameraBounds.height + 16) }
        : {}),
  });
  // Try the full width first so scrollbars from a user zoom cannot trap
  // the next fit at the floor. If it still pans, account for the bars.
  const frameFit = $derived(sceneFit(fitInput));
  const fit = $derived(frameFit.pans
    ? sceneFit({ ...fitInput, viewWidth: viewWidth ?? fitInput.viewWidth, scrollbarHeight })
    : frameFit);
  const viewportHeight = $derived(fit.fitHeight + (frameFit.pans ? scrollbarHeight : 0));
  const zoom = $derived(resolveZoom(requestedZoom ?? committedScale, fit));
  const readout = $derived(zoomReadout(zoom, fit.maxZoom));
  const placement = $derived(scenePlacement(cameraBounds, zoom, zoom > fit.zoom
    ? { fitWidth: viewWidth ?? fit.fitWidth, fitHeight: Math.max(0, viewportHeight - scrollbarHeight) }
    : fit));
  const canZoomIn = $derived(zoom < fit.maxZoom);
  const canZoomOut = $derived(zoom > fit.minZoom);

  // A new scene starts at its fit (Z-8).
  let cameraDocument: string | undefined;
  $effect.pre(() => {
    const id = semanticDocument.documentId;
    if (cameraDocument !== undefined && cameraDocument !== id) {
      untrack(() => {
        viewAll = false;
        if (fullscreen) exitFullscreen();
        resetToFit();
      });
      fittedFonts = undefined;
      browserMeasure = undefined;
      renderedBounds = undefined;
    }
    cameraDocument = id;
  });

  // Refit the camera and reset pan on every fold or unfold (uncontrolled toggle
  // or controlled `collapsed` change) so unfolding never leaves the diagram
  // overflowing the frame.
  const foldKey = $derived([...collapsedNow].sort().join("\0"));
  let cameraFoldKey: string | undefined;
  $effect.pre(() => {
    const key = foldKey;
    untrack(() => {
      if (cameraFoldKey !== undefined && cameraFoldKey !== key) resetToFit();
      cameraFoldKey = key;
    });
  });

  // Z-7: re-clamp a user-selected zoom when the allowed range changes.
  $effect(() => {
    if (!measured) return;
    const current = zoom;
    untrack(() => {
      if (requestedZoom !== undefined && requestedZoom !== current) requestedZoom = current;
    });
  });

  $effect(() => {
    const camera: DiagramSceneCamera = {
      zoom,
      readout,
      minZoom: fit.minZoom,
      maxZoom: fit.maxZoom,
      fitZoom: fit.zoom,
      pans: placement.overflowX || placement.overflowY,
    };
    untrack(() => onCameraChange?.(camera));
  });

  /** Z-1: any request lands inside the current range. The viewport centre is kept where scrolling allows. */
  export function setZoom(next: number): void {
    if (!Number.isFinite(next)) return;
    readCameraTokens();
    const before = zoom;
    const target = clampZoom(next, fit);
    // A request is recorded whatever its value, the fit zoom included: clearing
    // it here would restore the committed ERD scale and silently ignore the
    // reader. Only `resetToFit` (reset, fold, resize, new document) ends a
    // request.
    if (target === before) {
      requestedZoom = target;
      return;
    }
    const element = viewportEl;
    const centre =
      element === undefined
        ? undefined
        : {
            x: (element.scrollLeft + element.clientWidth / 2 - placement.translateX) / before,
            y: (element.scrollTop + element.clientHeight / 2 - placement.translateY) / before,
          };
    requestedZoom = target;
    if (element === undefined || centre === undefined) return;
    void tick().then(() => {
      element.scrollLeft = centre.x * zoom + placement.translateX - element.clientWidth / 2;
      element.scrollTop = centre.y * zoom + placement.translateY - element.clientHeight / 2;
    });
  }

  export function zoomIn(): void {
    setZoom(zoom * ZOOM_STEP_RATIO);
  }

  export function zoomOut(): void {
    setZoom(zoom / ZOOM_STEP_RATIO);
  }

  /** Z-3/Z-4: fit and reset are one action. An overflowing axis scrolls from its start. */
  export function fitToFrame(): void {
    // The DOM still shows the scene as it was before this call: a running
    // transition is ended here and read once its end state is patched in,
    // as is a scene the tokens read below have just replaced.
    const painted = animating ? undefined : scene;
    if (animating) settle();
    readCameraTokens();
    if (scene === painted) readRenderedBounds();
    resetToFit();
  }

  function enterFullscreen(): void {
    const target = figureEl;
    if (target === undefined) return;
    if (renderedBounds !== undefined && renderedBounds.scale < DEFAULT_MIN_READABLE_SCALE) renderedBounds = undefined;
    const doc = target.ownerDocument;
    const canNative = typeof target.requestFullscreen === "function" && doc.fullscreenEnabled !== false;
    if (canNative) {
      try {
        const pending = target.requestFullscreen();
        if (pending !== undefined && typeof pending.then === "function") {
          void pending.then(
            () => {
              if (doc.fullscreenElement === target) {
                nativeFullscreen = true;
                fallbackFullscreen = false;
              } else {
                nativeFullscreen = false;
                fallbackFullscreen = true;
              }
              void tick().then(() => measureFrame(true));
            },
            () => {
              nativeFullscreen = false;
              fallbackFullscreen = true;
              void tick().then(() => measureFrame(true));
            },
          );
          return;
        }
        if (doc.fullscreenElement === target) {
          nativeFullscreen = true;
          fallbackFullscreen = false;
          void tick().then(() => measureFrame(true));
          return;
        }
      } catch {
        // Fall through to the fixed-position overlay fallback.
      }
    }
    nativeFullscreen = false;
    fallbackFullscreen = true;
    void tick().then(() => measureFrame(true));
  }

  function exitFullscreen(): void {
    const target = figureEl;
    const doc = target?.ownerDocument;
    const wasActive = nativeFullscreen || fallbackFullscreen;
    if (wasActive && renderedBounds !== undefined && renderedBounds.scale < DEFAULT_MIN_READABLE_SCALE) renderedBounds = undefined;
    fallbackFullscreen = false;
    if (doc !== undefined && doc.fullscreenElement === target && typeof doc.exitFullscreen === "function") {
      try {
        const pending = doc.exitFullscreen();
        if (pending !== undefined && typeof pending.then === "function") {
          void pending.then(
            () => {
              nativeFullscreen = doc.fullscreenElement === target;
              void tick().then(() => measureFrame(true));
            },
            () => {
              nativeFullscreen = false;
              void tick().then(() => measureFrame(true));
            },
          );
          return;
        }
      } catch {
        // Clear local state below.
      }
    }
    nativeFullscreen = false;
    if (wasActive) {
      void tick().then(() => measureFrame(true));
    }
  }

  /** Toggle fullscreen using the Fullscreen API when available, with a fixed overlay fallback. */
  export function toggleFullscreen(): void {
    readCameraTokens();
    if (renderedBounds !== undefined && renderedBounds.scale < DEFAULT_MIN_READABLE_SCALE) renderedBounds = undefined;
    if (fullscreen) exitFullscreen();
    else enterFullscreen();
  }

  /** Enable or leave « Tout voir » mode (whole scene, no readability floor, no scroll). */
  export function setViewAll(enabled: boolean): void {
    const next = Boolean(enabled);
    if (next === viewAll) return;
    if (animating) settle();
    readCameraTokens();
    const exitingFullscreen = !next && fullscreen;
    renderedBounds = undefined;
    viewAll = next;
    if (exitingFullscreen) exitFullscreen();
    resetToFit();
    if (!exitingFullscreen) {
      const targetScene = scene;
      void tick().then(() => {
        if (scene === targetScene && viewAll === next) readRenderedBounds();
      });
    }
  }

  export function toggleViewAll(): void {
    setViewAll(!viewAll);
  }

  export function getCamera(): DiagramSceneCamera {
    return {
      zoom,
      readout,
      minZoom: fit.minZoom,
      maxZoom: fit.maxZoom,
      fitZoom: fit.zoom,
      pans: placement.overflowX || placement.overflowY,
    };
  }

  function onFigureKeydown(event: KeyboardEvent): void {
    if (event.key !== "Escape" || event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
    if (fallbackFullscreen) {
      exitFullscreen();
      event.preventDefault();
      return;
    }
    if (viewAll && !fullscreen) {
      setViewAll(false);
      event.preventDefault();
    }
  }

  function onKeydown(event: KeyboardEvent): void {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    // m5: shortcuts work from non-input descendants (card buttons, nodes);
    // only typing targets keep the keys.
    const target = event.target as HTMLElement | null;
    if (target !== null && target !== event.currentTarget) {
      const tag = target.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || target.isContentEditable || target.closest("[contenteditable]")) return;
    }
    if (!event.shiftKey && event.key === "Escape" && fallbackFullscreen) {
      exitFullscreen();
      event.preventDefault();
      return;
    }
    if (!event.shiftKey && roveFlow(event)) return;
    if (!event.shiftKey && flowSteps.length > 0 && ["]", "[", "Escape"].includes(event.key)) {
      if (event.key === "Escape" && flowState.selection === null && viewAll && !fullscreen) {
        setViewAll(false);
        event.preventDefault();
        return;
      }
      dispatchFlow({ type: event.key === "]" ? "next" : event.key === "[" ? "previous" : "escape" }); event.preventDefault(); return;
    }
    if (event.key === "+" || event.key === "=") zoomIn();
    else if (event.key === "-" || event.key === "_") zoomOut();
    else if (event.key === "0") fitToFrame();
    else return;
    event.preventDefault();
  }

  // Ctrl + wheel (and the trackpad pinch browsers report as Ctrl + wheel)
  // zooms; a plain wheel scrolls. Registered non-passive so the page zoom
  // is not triggered as well.
  $effect(() => {
    const element = viewportEl;
    if (element === undefined) return;
    const onWheel = (event: WheelEvent): void => {
      if (!event.ctrlKey && !event.metaKey) return;
      event.preventDefault();
      setZoom(zoom * Math.exp(-event.deltaY * WHEEL_ZOOM_RATE));
    };
    element.addEventListener("wheel", onWheel, { passive: false });
    return () => element.removeEventListener("wheel", onWheel);
  });

  // Two-finger pinch on a touch screen.
  const touches = new Map<number, { x: number; y: number }>();
  let pinch: { distance: number; zoom: number } | undefined;
  let touchOrigin: { x: number; y: number } | undefined;
  let suppressFlowClick = false;
  const touchDistance = (): number => {
    const [first, second] = [...touches.values()];
    return first === undefined || second === undefined ? 0 : Math.hypot(first.x - second.x, first.y - second.y);
  };
  function onPointerDown(event: PointerEvent): void {
    suppressFlowClick = false;
    if (event.pointerType !== "touch") return;
    touchOrigin = { x: event.clientX, y: event.clientY };
    touches.set(event.pointerId, { x: event.clientX, y: event.clientY });
    pinch = touches.size === 2 ? { distance: touchDistance(), zoom } : undefined;
  }
  function onPointerMove(event: PointerEvent): void {
    if (!touches.has(event.pointerId)) return;
    if (touchOrigin !== undefined && (event.clientX !== touchOrigin.x || event.clientY !== touchOrigin.y)) suppressFlowClick = true;
    touches.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (pinch === undefined || pinch.distance <= 0) return;
    event.preventDefault();
    setZoom(pinch.zoom * (touchDistance() / pinch.distance));
  }
  function onPointerEnd(event: PointerEvent): void {
    touches.delete(event.pointerId);
    pinch = undefined;
  }

  /* ── fold transition (T-1–T-4) ─────────────────────────────────── */

  let origin = $state.raw<ReadonlyMap<string, Rect>>();
  let progress = $state(1);
  let easing: Easing = (value) => value;
  let duration = 0;
  let startedAt = 0;
  let frameHandle: number | undefined;
  // The rectangles on screen after the last render: the start of the next
  // transition, interpolated ones included (T-4).
  let shown: ReadonlyMap<string, Rect> | undefined;
  let shownDocument: string | undefined;

  const eased = $derived(origin === undefined ? 1 : easing(progress));
  const displayed = $derived(origin === undefined ? sceneRects : displayedRects(origin, sceneRects, eased));
  const animating = $derived(origin !== undefined);

  function stopFrames(): void {
    if (frameHandle !== undefined) cancelAnimationFrame(frameHandle);
    frameHandle = undefined;
  }

  function settle(): void {
    stopFrames();
    origin = undefined;
    progress = 1;
  }

  function step(): void {
    frameHandle = undefined;
    const elapsed = performance.now() - startedAt;
    if (elapsed >= duration) {
      settle();
      return;
    }
    progress = elapsed / duration;
    frameHandle = requestAnimationFrame(step);
  }

  // Runs before the DOM is patched with a new layout, so the first frame
  // of a transition already draws the displayed rectangles, never a jump.
  $effect.pre(() => {
    const next = sceneRects;
    const documentId = semanticDocument.documentId;
    untrack(() => {
      const from = shown;
      const sameScene = shownDocument === documentId;
      shownDocument = documentId;
      if (from === undefined || !sameScene || sameRects(from, next)) {
        settle();
        return;
      }
      // T-3: the reduced-motion preference is read at toggle time.
      const reduced = typeof window.matchMedia === "function" && window.matchMedia(REDUCED_MOTION_QUERY).matches;
      duration = reduced ? 0 : foldTransitionMs(cameraTransitionMs, tokenValue(TOKEN_TRANSITION_DURATION));
      if (duration <= 0) {
        settle();
        return;
      }
      // T-4: retarget from what is displayed; no queue of stale targets.
      stopFrames();
      easing = parseEasing(tokenValue(TOKEN_EASING));
      origin = from;
      progress = 0;
      startedAt = performance.now();
      frameHandle = requestAnimationFrame(step);
    });
  });

  $effect(() => {
    shown = displayed;
  });

  $effect(() => () => {
    stopFrames();
    touches.clear();
    pinch = undefined;
    ownedCache.dispose();
  });

  /* ── drawing ───────────────────────────────────────────────────── */

  const rectOf = (node: SceneNodeModel): Rect => displayed.get(node.occurrence) ?? node.rect;
  const entering = (node: SceneNodeModel): boolean => origin !== undefined && !origin.has(node.occurrence);

  let pendingFoldFocus = $state<SceneOccurrenceRef>();
  $effect(() => {
    if (layoutPass.pending || pendingFoldFocus === undefined) return;
    const occurrence = pendingFoldFocus;
    pendingFoldFocus = undefined;
    // The effect runs after the settled layout has replaced the toggle in the DOM.
    untrack(() => {
      for (const candidate of viewportEl?.querySelectorAll<HTMLElement>("[data-scene-occurrence]") ?? []) {
        if (candidate.dataset["sceneOccurrence"] !== occurrence) continue;
        candidate.querySelector<HTMLElement>("button[aria-expanded]")?.focus({ preventScroll: true });
        return;
      }
    });
  });

  function toggleFold(node: SceneNodeModel): void {
    const occurrence = node.foldOccurrence ?? node.occurrence;
    const wasCollapsed = collapsedNow.includes(occurrence);
    const next = wasCollapsed
      ? collapsedNow.filter((id) => id !== occurrence)
      : [...collapsedNow, occurrence];
    pendingFoldFocus = node.occurrence;
    if (collapsed === undefined) foldState = next;
    onFoldChange?.(next, { occurrence, collapsed: !wasCollapsed });
  }

  const cardPropsOf = (node: SceneNodeModel) => {
    const fixed = supportsAuthoredGeometry && authoredGeometry;
    const cardTitle = node.presentation?.text.title ?? node.text ?? "";
    const projected = projectCardProps(node.presentation, {
      entityId: node.entity,
      ...(resolveGlyph === undefined ? {} : { resolveGlyph }),
    });
    return projected.kind === "card"
      ? {
          ...projected.props,
          ...(node.tone === undefined ? {} : { tone: node.tone }),
          ...(node.tonePaint === undefined ? {} : { tonePaint: node.tonePaint }),
          autoSize: true,
          ...(narrowCardsFit && !architecture && !portraitActive && !fixed ? { completeText: true } : {}),
          ...(foldableCards ? {
            collapsed: node.collapsed,
            toggle: {
              collapsed: node.collapsed,
              label: node.collapsed ? strings.expand(cardTitle) : strings.collapse(cardTitle),
              onToggle: () => toggleFold(node),
            },
          } : {}),
          ...(fixed ? { fixedSize: node.rect } : {}),
          height: node.rect.height,
        }
      : undefined;
  };

  const zonePropsOf = (node: SceneNodeModel, rect: Rect) => {
    const fixed = supportsAuthoredGeometry && authoredGeometry;
    const zoneTitle = node.presentation?.text.title ?? "";
    const hideToggle = scene?.r7Connectors === true && node.presentation?.form === "legend";
    const projected = projectZoneProps(node.presentation, {
      containerPadding: effectiveMetrics.containerPadding,
      entityId: node.entity,
      collapsed: node.collapsed,
      ...(hideToggle ? {} : { toggleLabel: node.collapsed ? strings.expand(zoneTitle) : strings.collapse(zoneTitle) }),
      width: rect.width,
      ...(resolveGlyph === undefined ? {} : { resolveGlyph }),
    });
    return projected.kind === "zone"
      ? {
          ...projected.props,
          ...(node.tone === undefined ? {} : { tone: node.tone }),
          ...(node.tonePaint === undefined ? {} : { tonePaint: node.tonePaint }),
          autoSize: !fixed,
          ...(narrowCardsFit && !architecture && !portraitActive && !fixed ? { completeText: true } : {}),
          height: rect.height,
        }
      : undefined;
  };

  const erdTable = $derived(semanticDocument.profileRefs.includes("erd@1") ? getProfilePainter("erd").renderErdTable(semanticDocument) : "");
  const processTable = $derived(semanticDocument.profileRefs.includes("process@1") ? getProfilePainter("process").renderProcessTable(semanticDocument) : "");
  const dataFlowTable = $derived(semanticDocument.profileRefs.includes("dataflow@1") ? getProfilePainter("process").renderDataFlowTable(semanticDocument) : "");
  const sequenceGeometryFor = $derived(isSequence ? getProfilePainter("sequence").sequenceGeometry(semanticDocument, (request) => ({ width: lineMeasurer(request).width })) : undefined);
  const sequenceSvg = $derived(
    sequenceGeometryFor === undefined
      ? ""
      : getProfilePainter("sequence").renderSequenceSvg(semanticDocument, sequenceGeometryFor),
  );
  const sequenceTable = $derived(
    sequenceGeometryFor === undefined ? "" : getProfilePainter("sequence").renderSequenceTable(semanticDocument, sequenceGeometryFor),
  );
  const stateTable = $derived(semanticDocument.profileRefs.includes("state@1") ? getProfilePainter("state").renderStateTable(semanticDocument) : "");
  const processBoxCardSvg = (box: ProcessBoxModel): string => getProfilePainter("process").renderProcessCardSvg(box);
  const stateBoxCardSvg = (box: StateBoxModel): string =>
    `<svg xmlns="http://www.w3.org/2000/svg" class="st-diagramStateCard" aria-hidden="true" width="100%" height="100%" viewBox="0 0 ${box.width} ${box.height}" style="font-family:var(--st-font-sans, Inter, system-ui, sans-serif)">${getProfilePainter("state").renderStateBoxSvg(box)}</svg>`;

  const edgeCornerRadius = $derived(effectiveMetrics.edgeCornerRadius ?? DEFAULT_EDGE_CORNER_RADIUS);
  const bridges = $derived(scene && (architecture || archimateScene) ? sceneBridges(scene, linkBridges, edgeCornerRadius) : undefined);
  const pathOf = (points: readonly { readonly x: number; readonly y: number }[], endTrim = 0): string =>
    connectorPath(points, edgeCornerRadius, endTrim);
  const pointsOf = (points: readonly { readonly x: number; readonly y: number }[]): string =>
    points.map((point) => `${point.x},${point.y}`).join(" ");

  const edgeLabelLineHeight = $derived(scaleEdgeLabelMeasurer(lineMeasurer, r7Mode ? effectiveMetrics.edgeLabelSize : undefined)({ text: "Mg", role: "edge-label", availableWidth: 400, allocatedLines: 1, folded: false }).height);
  const metricPaintVars = $derived(
    !r7Mode ? "" :
    (metrics?.edgeLabelSize !== undefined ||
      (effectiveMetrics.edgeLabelSize !== undefined && effectiveMetrics.edgeLabelSize !== DEFAULT_EDGE_LABEL_SIZE)
      ? `;--st-diagram-edge-label-size:${effectiveMetrics.edgeLabelSize}px`
      : "") +
    (metrics?.linkStrokeWidth !== undefined ? `;--st-diagram-link-stroke-width:${metrics.linkStrokeWidth}px` : "") +
    (metrics?.linkRelatedStrokeWidth !== undefined ? `;--st-diagram-link-related-stroke-width:${metrics.linkRelatedStrokeWidth}px` : "") +
    (metrics?.linkEmphasisStrokeWidth !== undefined ? `;--st-diagram-link-emphasis-stroke-width:${metrics.linkEmphasisStrokeWidth}px` : ""),
  );
  const overviewLabelPaintVars = $derived.by(() => {
    const size = scene?.overviewEdgeLabelSize;
    if (size === undefined) return "";
    const lineHeight = edgeLabelLineHeight * size / (effectiveMetrics.edgeLabelSize ?? DEFAULT_EDGE_LABEL_SIZE);
    return `;--st-diagram-overview-edge-label-size:${size}px;--st-diagram-overview-edge-label-line-height:${lineHeight}px`;
  });
  const viewportStyle = $derived(
    `height:${viewportHeight}px;${fullscreen ? "" : fitToWindow ? "max-height:calc(100vh - 24px);max-width:100%;margin-inline:auto;" : ownsFrameHeight || portraitFullHeight ? "" : `aspect-ratio:${narrowLayout ? NARROW_FIT_ASPECT : FIT_ASPECT};`}overflow-x:${placement.overflowX ? 'auto' : 'hidden'};overflow-y:${placement.overflowY ? 'auto' : 'hidden'};--st-diagram-zoom:${zoom};--st-diagram-label-line-height:${edgeLabelLineHeight}px${metricPaintVars}${overviewLabelPaintVars}${flowSteps.length > 0 ? `;--st-diagramSceneFigure-flowHit:${flowHitSize(zoom, flowTokens)}px` : ""}`,
  );
  const worldStyle = $derived(
    `transform:translate(${placement.translateX}px,${placement.translateY}px) scale(${zoom})`,
  );
</script>

<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
<figure
  bind:this={figureEl}
  class={`st-diagramSceneFigure${compact ? " st-diagramSceneFigure--compact" : ""}${fitToWindow ? " st-diagramSceneFigure--fitToWindow" : ""}${fullscreen ? " st-diagramSceneFigure--fullscreen" : ""}${fallbackFullscreen ? " st-diagramSceneFigure--fullscreenFallback" : ""}`}
  aria-label={label ?? title}
  data-zoom={zoom}
  data-layout-target={narrowLayout ? "narrow" : undefined}
  data-zoom-readout={readout}
  data-fit-to-window={fitToWindow ? "true" : undefined}
  data-view-all={viewAll ? "true" : undefined}
  data-fullscreen={fullscreenMode}
  data-scene-layout-pending={layoutPass.pending ? "" : undefined}
  data-scene-refused={layoutResult.status === "refused" ? layoutResult.refusals[0]?.code : undefined}
  onkeydown={onFigureKeydown}
>
  {#if title !== undefined}
    <figcaption class="st-diagramSceneFigure-title">{title}</figcaption>
  {/if}
  <div class="st-diagramSceneFigure-controls" bind:this={controlsEl} role="group" aria-label={strings.controls}>
    <IconButton size="sm" variant="secondary" aria-label={strings.zoomOut} disabled={!canZoomOut} onclick={zoomOut}>
      <Minus size="var(--st-component-button-anatomy-density-sm-fontSize)" aria-hidden="true" />
    </IconButton>
    <output class="st-diagramSceneFigure-readout" aria-live="polite" aria-label={strings.zoomLevel(readout)}>
      {readout} %
    </output>
    <IconButton size="sm" variant="secondary" aria-label={strings.zoomIn} disabled={!canZoomIn} onclick={zoomIn}>
      <Plus size="var(--st-component-button-anatomy-density-sm-fontSize)" aria-hidden="true" />
    </IconButton>
    <Button size="sm" variant="secondary" onclick={fitToFrame}>{strings.fit}</Button>
    <Button size="sm" variant="secondary" class="st-diagramSceneFigure-viewAll" aria-pressed={viewAll} onclick={toggleViewAll}>
      <Scan size="var(--st-component-diagramScene-controlIconSize, var(--st-component-button-anatomy-density-sm-fontSize))" aria-hidden="true" />
      <span>{strings.viewAll}</span>
    </Button>
    {#if strings.portrait !== undefined}
      <Button size="sm" variant="secondary" class="st-diagramSceneFigure-portrait" aria-pressed={portraitActive} onclick={() => { portrait = !portraitActive; }}>
        <Phone size="var(--st-component-diagramScene-controlIconSize, var(--st-component-button-anatomy-density-sm-fontSize))" aria-hidden="true" />
        <span>{strings.portrait}</span>
      </Button>
    {/if}
    <IconButton size="sm" variant="secondary" class="st-diagramSceneFigure-fullscreen" aria-label={strings.fullscreen} aria-pressed={fullscreen} onclick={toggleFullscreen}>
      {#if fullscreen}
        <Minimize2 size="var(--st-component-diagramScene-controlIconSize, var(--st-component-button-anatomy-density-sm-fontSize))" aria-hidden="true" />
      {:else}
        <Maximize2 size="var(--st-component-diagramScene-controlIconSize, var(--st-component-button-anatomy-density-sm-fontSize))" aria-hidden="true" />
      {/if}
    </IconButton>
  </div>
  {#if editingOffered}
    <!-- The Edit/Done controls sit outside the Zoom group: they are not camera
         controls and must not inherit its accessible name. -->
    {#if editorPhase === "active"}
      <Button size="sm" variant="secondary" class="st-diagramSceneFigure-done" onclick={finishEdit}>{strings.done}</Button>
    {:else}
      <Button size="sm" variant="secondary" class="st-diagramSceneFigure-edit" disabled={editorPhase === "loading"} aria-busy={editorPhase === "loading"} onclick={requestEdit}>{strings.edit}</Button>
    {/if}
  {/if}
  {#if flowSteps.length > 0}
    <div class="st-diagramSceneFigure-flowNavigator" role="group" aria-label={strings.navigator}>
      <Button size="sm" variant="secondary" onclick={() => dispatchFlow({ type: "previous" })}>{strings.previous}</Button>
      <output aria-label={strings.step}>{scene === undefined ? "" : announce(scene, flowState, strings)}</output>
      <Button size="sm" variant="secondary" onclick={() => dispatchFlow({ type: "next" })}>{strings.next}</Button>
      {#if scene !== undefined && scene.flows.scenarios.length >= 2}
        <Select label={strings.scenario} value={flowState.scenario === undefined ? "all" : `scenario:${flowState.scenario}`} onchange={(event) => { const value = event.currentTarget.value; dispatchFlow(value === "all" ? { type: "scenario" } : { type: "scenario", id: value.slice("scenario:".length) }); if (scenario !== undefined) { const select = event.currentTarget; void tick().then(() => { select.value = flowState.scenario === undefined ? "all" : `scenario:${flowState.scenario}`; }); } }}>
          <option value="all">{strings.allScenarios}</option>
          {#each scene.flows.scenarios as entry (entry.id)}<option value={`scenario:${entry.id}`}>{entry.label || strings.scenario}</option>{/each}
        </Select>
      {/if}
      <output class="st-diagramSceneFigure-flowDescription" aria-live="polite">{flowAnnouncement}</output>
    </div>
  {/if}
  <div class="st-diagramSceneFigure-frame" bind:this={frameEl}>
    <!-- m5: a refused layout draws visible text, not only the data attribute. -->
    {#if layoutResult.status === "refused"}
      <p class="st-diagramSceneFigure-refused" role="alert">
        Diagram unavailable ({layoutResult.refusals[0]?.code ?? "refused"})
      </p>
    {/if}
    <!-- The scrollable drawing region is focusable so the keyboard reaches
         both the scroll (arrow keys) and the camera keys (+, −, 0). -->
    <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
    <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
    <div
      class="st-diagramSceneFigure-viewport"
      bind:this={viewportEl}
      role="group"
      tabindex="0"
      aria-label={strings.viewport}
      aria-keyshortcuts={flowSteps.length > 0 ? "+ - 0 [ ] Escape" : "+ - 0"}
      aria-busy={animating || layoutPass.pending}
      data-pans={placement.overflowX || placement.overflowY ? "true" : "false"}
      style={viewportStyle}
      onkeydown={onKeydown}
      onpointerdown={onPointerDown}
      onpointermove={onPointerMove}
      onpointerup={onPointerEnd}
      onpointercancel={onPointerEnd}
      onpointerover={(event) => flowPointer(event, false)}
      onpointerout={(event) => flowPointer(event, true)}
      onfocusin={(event) => flowFocus(event, false)}
      onfocusout={(event) => flowFocus(event, true)}
      onclick={flowClick}
      onclickcapture={flowClickCapture}
    >
      <div
        class="st-diagramSceneFigure-extent"
        style={`width:${placement.contentWidth}px;height:${placement.contentHeight}px`}
      >
        <div class="st-diagramSceneFigure-world" style={worldStyle} data-flow-active={flowHighlight !== undefined && (flowHighlight.primary.size > 0 || flowHighlight.dimmed.size > 0) ? "true" : undefined}>
          {#if isSequence && sequenceSvg !== "" && sequenceGeometryFor !== undefined}
            <div
              class="st-diagramSceneFigure-sequence"
              data-sequence-scene=""
              data-sequence-width={sequenceGeometryFor.width}
              data-sequence-height={sequenceGeometryFor.height}
              style={getProfilePainter("sequence").sequenceSceneStyle(sequenceGeometryFor)}
            >{@html sequenceSvg}</div>
          {:else if scene !== undefined}
            {#snippet legendList(legendRows: AuthoredCombinedLegend | SceneLinkLegend)}
              <ul class="st-diagramSceneFigure-legendList">
                {#each legendRows.entries as entry (entry.key)}
                  {@const swatch = linkLegendSwatchGeometry(entry, effectiveMetrics)}
                  <li
                    class="st-diagramSceneFigure-legendItem"
                    data-legend-style={entry.key}
                    data-edge-stroke={entry.strokeStyle}
                    data-edge-arrowhead={entry.arrowhead}
                    data-edge-emphasis={entry.emphasis}
                  >
                    <svg class="st-diagramSceneFigure-legendSwatch" viewBox={swatch.viewBox} aria-hidden="true">
                      <path
                        data-legend-swatch={entry.key}
                        d={swatch.linePath}
                        fill="none"
                        stroke={swatch.stroke}
                        stroke-width={swatch.strokeWidth}
                        stroke-dasharray={swatch.dashArray}
                        style={connectorDashPaint(entry.strokeStyle)}
                      />
                      {#if swatch.arrowPath !== undefined}
                        <path
                          d={swatch.arrowPath}
                          fill={swatch.arrowFill}
                          stroke={swatch.arrowStroke}
                          stroke-width={swatch.arrowStrokeWidth}
                        />
                      {/if}
                    </svg>
                    <span class="st-diagramSceneFigure-legendLabel">{entry.label}</span>
                  </li>
                {/each}
                {#each legendRows.entityMarks ?? [] as mark (mark.kind)}
                  <li class="st-diagramSceneFigure-legendItem" data-legend-mark={mark.kind}>
                    <svg class="st-diagramSceneFigure-legendSwatch" viewBox={`0 0 ${legendRows.swatchWidth} ${legendRows.swatchHeight}`} aria-hidden="true">
                      {#if mark.kind === "proposed"}
                        <rect x="10" y="1" width="24" height="14" rx="4" fill="none" stroke="var(--st-semantic-border-strong, #64748b)" stroke-width="1.5" stroke-dasharray="4 3" />
                      {:else}
                        <rect x="12" y="1" width="20" height="14" rx="3" fill="var(--st-semantic-surface-subtle, #f8fafc)" stroke="var(--st-semantic-border-strong, #64748b)" stroke-width="1.5" />
                        <path d="M19 9h6m-3-3v6" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" />
                      {/if}
                    </svg>
                    <span class="st-diagramSceneFigure-legendLabel">{mark.label}</span>
                  </li>
                {/each}
              </ul>
            {/snippet}
            {#snippet sceneNode(node: SceneNodeModel)}
              {@const rect = rectOf(node)}
              <div
                class="st-diagramSceneFigure-node"
                data-scene-occurrence={node.occurrence}
                data-scene-kind={node.kind}
                data-authored-legend={scene.r7Connectors && node.presentation?.form === "legend" ? "" : undefined}
                data-flow-state={stateOf(node.occurrence)}
                style={`left:${rect.x}px;top:${rect.y}px;width:${rect.width}px;height:${rect.height}px${entering(node) ? `;opacity:${eased}` : ""}`}
              >
                {#if node.kind === "erd" && node.erd}
                  <div class="st-diagramErd-svg"><svg viewBox={`0 0 ${node.erd.width} ${node.erd.height}`} width="100%" height="100%" aria-hidden="true">{@html getProfilePainter("erd").renderErdCardSvg(node.erd, { live: true })}</svg></div>
                  <DiagramFoldToggle profile="Erd" headerHeight={node.erd.headerHeight} collapsed={node.collapsed}
                    label={node.collapsed ? strings.expand(node.erd.title) : strings.collapse(node.erd.title)} onToggle={() => toggleFold(node)} />
                {:else if node.kind === "process" && node.processBox}
                  <div class="st-diagramProcess-svg">{@html processBoxCardSvg(node.processBox)}</div>
                {:else if node.kind === "state" && node.stateBox}
                  <div class="st-diagramState-svg">{@html stateBoxCardSvg(node.stateBox)}</div>
                {:else if isArchimateNode(semanticDocument, node)}
                  <!-- archimate@2: the same fragment builder as renderSceneSvg (one painter). -->
                  <div class="st-diagramArchimate-svg" data-archimate-live="" role="presentation" onclick={() => selectNode(node, { entityId: node.entity })}>
                    <svg xmlns="http://www.w3.org/2000/svg" aria-hidden="true" width="100%" height="100%" viewBox={`0 0 ${rect.width} ${rect.height}`}>{@html getProfilePainter("archimate").archimateNodeFragment(semanticDocument, node, measureForCard(node.collapsed), { live: true })}</svg>
                  </div>
                  {#if node.kind === "zone"}
                    <DiagramFoldToggle profile="Archimate" collapsed={node.collapsed}
                      side={archimateFoldSide(semanticDocument.entities[node.entity]?.type, node.presentation?.foldSide)}
                      label={node.collapsed ? strings.expand(node.text) : strings.collapse(node.text)} onToggle={() => toggleFold(node)} />
                  {:else if foldableCards && node.kind === "card" && semanticDocument.entities[node.entity]?.type !== "junction"}
                    <DiagramFoldToggle profile="Archimate" collapsed={node.collapsed}
                      side="left"
                      label={node.collapsed ? strings.expand(node.text) : strings.collapse(node.text)} onToggle={() => toggleFold(node)} />
                  {/if}
                {:else if node.kind === "card"}
                  {@const cardProps = cardPropsOf(node)}
                  {#if cardProps !== undefined}
                    <DiagramCard {...cardProps} measure={measureForCard(false)} onSelect={(event) => selectNode(node, event)} />
                  {/if}
                {:else if node.kind === "zone"}
                  {@const zoneProps = zonePropsOf(node, rect)}
                  {#if zoneProps !== undefined}
                    <DiagramZone {...zoneProps} measure={node.collapsed ? measureForCard(true) : effectiveMeasure} onSelect={(event) => selectNode(node, event)} onToggle={() => toggleFold(node)} />
                  {/if}
                  {#if node.combinedLegend !== undefined}
                    {@const cl = node.combinedLegend}
                    <div
                      class="st-diagramSceneFigure-authoredCombined"
                      style={`top:${cl.topOffset - cl.rowGap}px;left:${cl.padding}px;right:${cl.padding}px;--st-diagram-legend-header-gap:${cl.headerGap}px;--st-diagram-legend-row-height:${cl.rowHeight}px;--st-diagram-legend-row-gap:${cl.rowGap}px;--st-diagram-legend-swatch-width:${cl.swatchWidth}px;--st-diagram-legend-swatch-height:${cl.swatchHeight}px;--st-diagram-legend-swatch-gap:${cl.swatchGap}px;--st-diagram-legend-font-size:${cl.fontSize}px`}
                    >
                      {@render legendList(cl)}
                    </div>
                  {/if}
                {:else if node.kind === "legend-key" && node.swatch !== undefined}
                  <div class="st-diagramSceneFigure-label st-diagramSceneFigure-legendKey" data-entity={node.entity}><span
                      class="st-diagramSceneFigure-legendKeySwatch"
                      data-legend-key-swatch=""
                      style={`background:${node.swatch.fill};border-color:${node.swatch.stroke}`}
                      aria-hidden="true"
                    ></span><span class="st-diagramSceneFigure-legendKeyText">{node.text}</span></div>
                {:else}
                  <div class="st-diagramSceneFigure-label" data-entity={node.entity}>{node.text}</div>
                {/if}
              </div>
            {/snippet}
            {@const hasArchimateEdges = scene.edges.some((edge) => edge.archimate !== undefined)}
            {@const archimateShafts = hasArchimateEdges ? getProfilePainter("archimate").archimateEdgeFragments(scene.edges, { bridges: bridges?.options, radius: edgeCornerRadius, ink: "var(--st-component-diagramScene-linkStroke, var(--st-semantic-text-primary, #0f172a))" }) : new Map()}
            {@const connectorMask = sceneConnectorMask(scene)}
            {@const extraMarkers = extraConnectorMarkers(scene.edges, markerIds)}
            <!-- Paint order (diagram-canvas `scenePaintPlane`): expanded zone
                 frames, connectors, boxes, labels last. A zone frame is opaque:
                 painted after the connectors it would hide every route that
                 runs inside it. The connector layer is masked over the footer
                 text a frame paints itself, so a route leaving a zone passes
                 behind it. Edges and labels fade in with the transition (T-1)
                 while the boxes move. -->
            {#each sceneNodesOnPlane(scene.nodes, "frame") as node (node.occurrence)}{@render sceneNode(node)}{/each}
            <svg
              class="st-diagramSceneFigure-edges"
              data-process-connectors={scene.processConnectors ? "" : undefined}
              aria-hidden="true"
              style={animating ? `opacity:${eased}` : undefined}
            >
              <defs><marker id={arrowId} viewBox="0 0 10 10" refX="9" refY="5" markerUnits={scene.r7Connectors ? "userSpaceOnUse" : undefined} markerWidth={scene.r7Connectors ? "10.5" : "7"} markerHeight={scene.r7Connectors ? "10.5" : "7"} orient="auto-start-reverse"><path d="M0 0L10 5L0 10Z" fill={scene.r7Connectors && !scene.processConnectors ? "var(--st-component-diagramScene-linkStroke, var(--st-semantic-text-primary, #0f172a))" : "var(--st-component-diagramScene-edgeStroke, #64748b)"} /></marker>{#each extraMarkers as marker (marker.id)}<marker id={marker.id} data-arrowhead-kind={marker.kind} data-arrowhead-emphasis={marker.emphasis} viewBox={marker.viewBox} refX={marker.refX} refY={marker.refY} markerUnits={marker.markerUnits} markerWidth={marker.markerWidth} markerHeight={marker.markerHeight} orient={marker.orient}><path d={marker.path} fill={marker.fill} stroke={marker.stroke} stroke-width={marker.strokeWidth} /></marker>{/each}{#if connectorMask !== undefined}<mask id={maskId} maskUnits="userSpaceOnUse" x={connectorMask.region.x} y={connectorMask.region.y} width={connectorMask.region.width} height={connectorMask.region.height}><rect x={connectorMask.region.x} y={connectorMask.region.y} width={connectorMask.region.width} height={connectorMask.region.height} fill="#fff" />{#each connectorMask.cutouts as cutout, index (index)}<rect data-scene-cutout={index} x={cutout.x} y={cutout.y} width={cutout.width} height={cutout.height} fill="#000" />{/each}</mask>{/if}</defs>
              <g data-scene-connectors="" mask={connectorMask === undefined ? undefined : `url(#${maskId})`}>
              {#each scene.edges as edge (edge.occurrence)}
                {#if edge.archimate !== undefined}
                  <g data-archimate-live-edge={edge.occurrence}>{@html archimateShafts.get(edge.occurrence) ?? ""}</g>
                {:else if edge.r7}
                  <path marker-end={edge.head === undefined ? connectorMarkerRef(edge, markerIds) : undefined} stroke-dasharray={connectorDashArray(edge.strokeStyle)} style={connectorDashPaint(edge.strokeStyle)} class="st-diagramSceneFigure-edge" data-scene-edge={edge.occurrence} data-comb-carrier={edge.combCarrier} data-connector-mode="r7" data-edge-stroke={edge.strokeStyle} data-edge-arrowhead={edge.arrowhead} data-edge-emphasis={edge.emphasis} data-edge-tip={edge.head === undefined ? undefined : `${edge.head.tip.x},${edge.head.tip.y}`} data-edge-pullback={edge.head === undefined ? undefined : edge.head.pullbackWorld} data-flow-step={edge.flow?.relation} data-flow-bundle={edge.bundle?.id} data-flow-state={stateOf(edge.occurrence)} d={bridges?.paths.get(edge.occurrence) ?? pathOf(edge.points, edge.head?.pullbackWorld ?? 0)} />
                  {#if edge.head !== undefined}
                    <path class="st-diagramSceneFigure-edgeHead" data-connector-part="head" data-head-for={edge.occurrence} data-edge-emphasis={edge.emphasis} d={edge.head.path} fill={edge.emphasis === "emphasis" ? "var(--st-component-diagramScene-linkEmphasisStroke, var(--st-semantic-border-interactive, #001f33))" : scene.processConnectors ? "var(--st-component-diagramScene-edgeStroke, #64748b)" : "var(--st-component-diagramScene-linkStroke, var(--st-semantic-text-primary, #0f172a))"} />
                  {/if}
                {:else}
                  <polyline marker-end={edge.markers === undefined && !edge.directed ? `url(#${arrowId})` : undefined} class="st-diagramSceneFigure-edge" data-scene-edge={edge.occurrence} data-flow-step={edge.flow?.relation} data-flow-bundle={edge.bundle?.id} data-flow-state={stateOf(edge.occurrence)} points={pointsOf(edge.points)} />
                {/if}
                {#if edge.directed}
                  <polyline class="st-diagramSceneFigure-flowHit" data-flow-hit={edge.occurrence} points={pointsOf(edge.points)} />
                  {#each edge.arrows as arrow, index (index)}
                    <path class="st-diagramSceneFigure-flowArrow" data-flow-arrow={edge.occurrence} data-flow-state={stateOf(edge.occurrence)} d={flowTokens.flowArrowPath} transform={`translate(${arrow.tip.x} ${arrow.tip.y}) rotate(${arrow.angle}) translate(${-flowTokens.flowArrowLength} ${-flowTokens.flowArrowWidth / 2})`} />
                  {/each}
                {/if}
              {/each}
              <!-- archimate@2 heads: one layer above every shaft, a shared fan's head painted once. -->
              {#if hasArchimateEdges}
                <g data-archimate-live-heads="">{@html getProfilePainter("archimate").archimateHeadLayer(scene.edges, { radius: edgeCornerRadius, ink: "var(--st-component-diagramScene-linkStroke, var(--st-semantic-text-primary, #0f172a))" })}</g>
              {/if}
              {#each scene.edges as edge (edge.occurrence)}
                {#if edge.markers}<g>{@html edge.markers}</g>{/if}
              {/each}
              {#each scene.labels as edgeLabel (edgeLabel.occurrence)}
                {#if edgeLabel.leader}
                  {#if scene.r7Connectors && !edgeLabel.erd}
                    <path class="st-diagramSceneFigure-edge" data-scene-leader={edgeLabel.occurrence} data-connector-mode="r7" d={pathOf(edgeLabel.leader)} />
                  {:else}
                    <polyline class="st-diagramSceneFigure-edge" data-scene-leader={narrowCardsFit ? edgeLabel.occurrence : undefined} points={pointsOf(edgeLabel.leader)} />
                  {/if}
                {/if}
              {/each}
              </g>
            </svg>
            {#each sceneNodesOnPlane(scene.nodes, "box") as node (node.occurrence)}{@render sceneNode(node)}{/each}
            {#each scene.badges as badge (badge.id)}
              <button type="button" class="st-diagramSceneFigure-flowBadge" data-flow-badge={badge.id} data-flow-state={stateOf(badge.occurrence)} aria-pressed={JSON.stringify(selectedVisible) === JSON.stringify(badge.target)} aria-describedby={descriptionId("badge", badge.id)} tabindex={badgeTab === badge.id ? 0 : -1} style={`left:${badge.box.x}px;top:${badge.box.y}px;width:${badge.box.width}px;height:${badge.box.height}px`}>{badge.text}</button>
              <span class="st-diagramSceneFigure-flowDescription" id={descriptionId("badge", badge.id)}>{flowDescription(badge.target)}</span>
            {/each}
            {#each scene.nodeTargets as target (target.occurrence)}
              <button type="button" class="st-diagramSceneFigure-flowNode" data-flow-node={target.occurrence} data-flow-state={stateOf(target.occurrence)} aria-label={flowDescription(boxTarget(target.occurrence))} aria-pressed={selectedVisible?.kind === "box" && selectedVisible.occurrence === target.occurrence} aria-describedby={descriptionId("node", target.occurrence)} tabindex={nodeTab === target.occurrence ? 0 : -1} style={`left:${target.anchor.x}px;top:${target.anchor.y}px`}>{strings.node}</button>
              <span class="st-diagramSceneFigure-flowDescription" id={descriptionId("node", target.occurrence)}>{flowDescription(boxTarget(target.occurrence))}</span>
            {/each}
            {#each scene.labels as edgeLabel (edgeLabel.occurrence)}
              <div
                class="st-diagramSceneFigure-edgeLabel"
                data-scene-label={edgeLabel.occurrence}
                data-on-route={edgeLabel.onRoute ? "" : undefined}
                data-connector-mode={scene.r7Connectors && !edgeLabel.erd ? "r7" : undefined}
                title={edgeLabel.title}
                data-erd-label={edgeLabel.erd || undefined}
                data-erd-pill={edgeLabel.erdPill ? "" : undefined}
                data-process-pill={scene.processConnectors && !edgeLabel.erd && edgeLabel.bundle === undefined ? "" : undefined}
                style={`left:${edgeLabel.box.x}px;top:${edgeLabel.box.y}px;width:${edgeLabel.box.width}px;height:${edgeLabel.box.height}px${sceneLabelPillStyle(edgeLabel, architecture)}${animating ? `;opacity:${eased}` : ""}`}
              >
                {#if edgeLabel.bundle !== undefined}
                  <strong class="st-diagramSceneFigure-bundleHeader">{edgeLabel.bundle.header}</strong>
                  {#each edgeLabel.bundle.groups as group, index (index)}
                    <div class="st-diagramSceneFigure-bundleRelation" data-bundle-relation={index}>
                      <span aria-hidden="true">•</span><div>{#each group.lines as line}<span>{line}</span>{/each}</div>
                    </div>
                  {/each}
                {:else}
                  {#each edgeLabel.lines as line, lineIndex (lineIndex)}{edgeLabel.spaceBefore?.[lineIndex] ? " " : ""}<span>{line}</span>{/each}
                {/if}
              </div>
            {/each}
            {#if scene.linkLegend !== undefined}
              <aside
                class="st-diagramSceneFigure-legend"
                aria-label={scene.linkLegend.title}
                data-scene-legend=""
                data-legend-anchor={scene.linkLegend.anchor}
                style={linkLegendBoxStyle(scene.linkLegend, animating ? eased : undefined)}
              >
                <details open>
                  <summary class="st-diagramSceneFigure-legendTitle" aria-label={scene.linkLegend.title}>
                    <span>{scene.linkLegend.title}</span>
                    <svg width="22" height="22" viewBox="0 0 22 22" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
                      <path d="M2 5h4m3 0h11M2 11h4m3 0h11M2 17h4m3 0h11" />
                    </svg>
                  </summary>
                  {@render legendList(scene.linkLegend)}
                </details>
              </aside>
            {/if}
            {#if scene.processLegend !== undefined}
              <aside
                class="st-diagramSceneFigure-legend"
                role="region"
                aria-label={scene.processLegend.title}
                data-scene-legend=""
                data-legend-anchor={scene.processLegend.anchor}
                data-process-legend=""
                style={`left:${scene.processLegend.rect.x}px;top:${scene.processLegend.rect.y}px;width:${scene.processLegend.rect.width}px;height:${scene.processLegend.rect.height}px`}
              >
                <div class="st-diagramSceneFigure-legendTitle">{scene.processLegend.title}</div>
                <ul class="st-diagramSceneFigure-legendList">
                  {#each scene.processLegend.entries as entry (entry.category)}
                    <li class="st-diagramSceneFigure-legendItem" data-process-role={entry.category}>
                      <svg class="st-diagramSceneFigure-legendSwatch" viewBox={`0 0 ${scene.processLegend.swatchWidth} ${scene.processLegend.swatchHeight}`} aria-hidden="true">
                        <rect x="0" y="0" width={scene.processLegend.swatchWidth} height={scene.processLegend.swatchHeight} rx="4" fill={entry.fill} stroke={entry.stroke} stroke-width="1.5" />
                      </svg>
                      <span class="st-diagramSceneFigure-legendLabel">{entry.label}</span>
                    </li>
                  {/each}
                </ul>
              </aside>
            {/if}
          {/if}
        </div>
      </div>
    </div>
  </div>
  {#if editorPhase !== "idle"}
    <!-- The editor attaches inside the existing figure: one camera, one input
         owner, one drawing, no nested figure (plan §3). -->
    <div class="st-diagramSceneFigure-editorSlot" bind:this={editorSlotEl}></div>
  {/if}
  {#if editorError !== undefined}
    <p class="st-diagramSceneFigure-editorError" role="alert">{strings.editorError(editorError)}</p>
  {/if}
  {#if scene}<div class="st-diagramSceneFigure-fallback">{#each sceneTextRows(scene, semanticDocument, strings) as row}<p>{row}</p>{/each}</div>{/if}
  {#if erdTable}<div class="st-diagramErd-fallback">{@html erdTable}</div>{/if}
  {#if processTable}<div class="st-diagramProcess-fallback">{@html processTable}</div>{/if}
  {#if dataFlowTable}<div class="st-diagramDataFlow-fallback">{@html dataFlowTable}</div>{/if}
  {#if sequenceTable}<div class="st-diagramSequence-fallback">{@html sequenceTable}</div>{/if}
  {#if stateTable}<div class="st-diagramState-fallback">{@html stateTable}</div>{/if}
</figure>

<style>
  .st-diagramSceneFigure-fallback { position: absolute; width: var(--st-component-diagramCard-ruleHeight, 1px); height: var(--st-component-diagramCard-ruleHeight, 1px); padding: 0; margin: calc(-1 * var(--st-component-diagramCard-ruleHeight, 1px)); overflow: hidden; clip-path: inset(50%); white-space: nowrap; }

  /* The native fold button is a sibling of the profile drawing. */
  .st-diagramArchimate-svg { height: 100%; width: 100%; }
  .st-diagramArchimate-svg svg { display: block; overflow: visible; }
  .st-diagramSceneFigure-flowNavigator { display: flex; align-items: center; gap: var(--st-spacing-2); grid-column: 1 / -1; }
  .st-diagramSceneFigure-flowHit { fill: none; stroke: var(--st-component-diagramScene-flowHitStroke); stroke-width: var(--st-component-diagramScene-flowHitWidth); pointer-events: stroke; cursor: pointer; }
  .st-diagramSceneFigure-edge[data-flow-step] { stroke: var(--st-component-diagramScene-flowStroke); stroke-width: var(--st-component-diagramScene-flowStrokeWidth); }
  .st-diagramSceneFigure-flowArrow { fill: var(--st-component-diagramScene-flowStroke); }
  .st-diagramSceneFigure-flowBadge, .st-diagramSceneFigure-flowNode { position: absolute; box-sizing: border-box; color: var(--st-component-diagramScene-flowBadgeText); background: var(--st-component-diagramScene-flowBadgeBackground); border: var(--st-component-diagramScene-flowStrokeWidth) solid var(--st-component-diagramScene-flowBadgeBorder); border-radius: var(--st-component-diagramScene-flowBadgeRadius); font-family: var(--st-component-diagramCard-fontFamily); font-size: var(--st-component-diagramScene-flowBadgeFontSize); line-height: var(--st-component-diagramScene-flowBadgeLineHeight); padding: 0; cursor: pointer; }
  .st-diagramSceneFigure-flowBadge::before { content: ""; position: absolute; left: 50%; top: 50%; transform: translate(-50%, -50%); min-width: 100%; min-height: 100%; width: var(--st-diagramSceneFigure-flowHit); height: var(--st-diagramSceneFigure-flowHit); }
  .st-diagramSceneFigure-flowNode { opacity: var(--st-component-diagramScene-flowHiddenOpacity); pointer-events: none; min-width: var(--st-diagramSceneFigure-flowHit); min-height: var(--st-diagramSceneFigure-flowHit); }
  .st-diagramSceneFigure-flowNode:focus-visible { pointer-events: auto; }
  .st-diagramSceneFigure-flowDescription { position: absolute; clip-path: inset(50%); width: 0; height: 0; overflow: hidden; }
  [data-flow-active] [data-flow-state="dim"] { opacity: var(--st-component-diagramScene-flowDimOpacity); }
  .st-diagramSceneFigure-edge[data-flow-state="primary"] { stroke: var(--st-component-diagramScene-flowPrimaryStroke); stroke-width: var(--st-component-diagramScene-flowPrimaryStrokeWidth); }
  .st-diagramSceneFigure-edge[data-flow-state="related"] { stroke: var(--st-component-diagramScene-flowStroke); stroke-width: var(--st-component-diagramScene-flowRelatedStrokeWidth); }
  .st-diagramSceneFigure-flowArrow[data-flow-state="primary"] { fill: var(--st-component-diagramScene-flowPrimaryStroke); }
  .st-diagramSceneFigure-node[data-flow-state="primary"] { outline: var(--st-component-diagramScene-flowOutlineWidth) solid var(--st-component-diagramScene-flowPrimaryStroke); }
  .st-diagramSceneFigure-flowBadge[aria-pressed="true"] { color: var(--st-component-diagramScene-flowBadgeBackground); background: var(--st-component-diagramScene-flowPrimaryStroke); }
  .st-diagramSceneFigure-flowNode:not(:focus-visible) { opacity: var(--st-component-diagramScene-flowHiddenOpacity); }
  .st-diagramSceneFigure-flowBadge:focus-visible, .st-diagramSceneFigure-flowNode:focus-visible { opacity: var(--st-component-diagramScene-flowFullOpacity); outline: var(--st-component-diagramScene-flowOutlineWidth) solid var(--st-component-diagramScene-flowFocusOutline); }
  .st-diagramErd-svg { height: 100%; width: 100%; }
  /* The card is an SVG fragment (`renderErdCardSvg`), so it is parsed inside an
     `<svg>` whose viewBox is the plan box: injected into HTML the parser makes
     an XHTML `G` and every self-closing `<rect/>`/`<path/>` swallows the text
     that follows it. The stroke of the frame sits on the plan box edge, so the
     viewport must not clip it. */
  .st-diagramErd-svg svg { display: block; overflow: visible; }

  .st-diagramSceneFigure-edgeLabel[data-erd-label] { background: var(--st-semantic-surface-default); }
  /* The annex table stays in the document for assistive technology and is
     clipped out of the picture, like the scene text rows above it. */
  .st-diagramErd-fallback { position: absolute; width: var(--st-component-diagramCard-ruleHeight, 1px); height: var(--st-component-diagramCard-ruleHeight, 1px); padding: 0; margin: calc(-1 * var(--st-component-diagramCard-ruleHeight, 1px)); overflow: hidden; clip-path: inset(50%); white-space: nowrap; color: var(--st-semantic-text-primary); }
  .st-diagramProcess-svg { height: 100%; width: 100%; }
  .st-diagramState-svg { height: 100%; width: 100%; }
  .st-diagramState-fallback { grid-column: 1 / -1; overflow: auto; color: var(--st-semantic-text-primary); }
  .st-diagramProcess-fallback { grid-column: 1 / -1; overflow: auto; color: var(--st-semantic-text-primary); }
  /* The sequence layer is a positioned block inside the absolute world: its
     own width/height come from the geometry, so the drawing surface is never
     the 0 × 0 of an `inset: 0` box with no sized ancestor. */
  /* The SVG is injected through {@html}, so it is unscoped: only the layer's own
     box can be sized here, and the drawing sets its own intrinsic width/height. */
  .st-diagramSceneFigure-sequence { position: relative; display: block; }
  .st-diagramSequence-fallback { grid-column: 1 / -1; overflow: auto; color: var(--st-semantic-text-primary); }
  .st-diagramDataFlow-fallback { grid-column: 1 / -1; overflow: auto; color: var(--st-semantic-text-primary); }
  .st-diagramSceneFigure {
    /* Title and camera controls share the first row; the frame spans both. */
    align-items: center;
    display: grid;
    gap: var(--st-spacing-2, 0.5rem);
    grid-template-columns: minmax(0, 1fr) auto;
    margin: 0;
    min-width: 0;
  }
  .st-diagramSceneFigure[data-layout-target="narrow"] {
    grid-template-columns: minmax(0, 1fr);
  }
  .st-diagramSceneFigure[data-layout-target="narrow"] .st-diagramSceneFigure-controls {
    grid-column: 1;
    justify-content: flex-start;
  }
  .st-diagramSceneFigure--compact {
    gap: var(--st-spacing-1, 0.25rem);
  }
  .st-diagramSceneFigure--fitToWindow {
    margin-inline: auto;
    max-width: 100%;
  }
  .st-diagramSceneFigure--fitToWindow .st-diagramSceneFigure-viewport {
    margin-inline: auto;
    max-height: calc(100vh - var(--st-spacing-6, 1.5rem));
    max-width: 100%;
  }
  .st-diagramSceneFigure-title {
    color: var(--st-semantic-text-primary);
    grid-column: 1;
    font-weight: var(--st-component-button-anatomy-typography-weight);
  }
  .st-diagramSceneFigure--compact .st-diagramSceneFigure-title {
    font-size: var(--st-component-button-anatomy-density-sm-fontSize, 0.875rem);
  }
  .st-diagramSceneFigure-controls {
    align-items: center;
    display: inline-flex;
    flex-wrap: wrap;
    gap: var(--st-spacing-1, 0.25rem);
    grid-column: 2;
    justify-content: flex-end;
  }
  .st-diagramSceneFigure-controls :global(.st-diagramSceneFigure-viewAll) {
    gap: var(--st-component-diagramScene-controlGap, var(--st-spacing-1, 0.25rem));
  }
  .st-diagramSceneFigure-controls :global(.st-diagramSceneFigure-viewAll[aria-pressed="true"]),
  .st-diagramSceneFigure-controls :global(.st-diagramSceneFigure-portrait[aria-pressed="true"]),
  .st-diagramSceneFigure-controls :global(.st-diagramSceneFigure-fullscreen[aria-pressed="true"]),
  .st-diagramSceneFigure-controls :global(.st-diagramSceneFigure-viewAll[aria-pressed="true"]:not(:disabled):hover),
  .st-diagramSceneFigure-controls :global(.st-diagramSceneFigure-portrait[aria-pressed="true"]:not(:disabled):hover),
  .st-diagramSceneFigure-controls :global(.st-diagramSceneFigure-fullscreen[aria-pressed="true"]:not(:disabled):hover) {
    background: var(--st-component-diagramScene-controlActiveBackground, var(--st-semantic-action-primary));
    border-color: var(--st-component-diagramScene-controlActiveBorder, var(--st-semantic-action-primary));
    color: var(--st-component-diagramScene-controlActiveText, var(--st-semantic-action-primaryText));
  }
  .st-diagramSceneFigure--fullscreen,
  .st-diagramSceneFigure:fullscreen {
    align-content: stretch;
    background: var(--st-component-diagramScene-fullscreenBackground, var(--st-semantic-surface-default));
    box-sizing: border-box;
    grid-template-rows: auto minmax(0, 1fr);
    height: 100vh;
    height: 100dvh;
    inset: 0;
    padding: var(--st-component-diagramScene-fullscreenPadding, var(--st-spacing-4, 1rem));
    width: 100vw;
  }
  .st-diagramSceneFigure--fullscreen:has(.st-diagramSceneFigure-flowNavigator),
  .st-diagramSceneFigure:fullscreen:has(.st-diagramSceneFigure-flowNavigator) {
    grid-template-rows: auto auto minmax(0, 1fr);
  }
  .st-diagramSceneFigure[data-layout-target="narrow"]:is(.st-diagramSceneFigure--fullscreen, :fullscreen):has(> figcaption) {
    grid-template-rows: auto auto minmax(0, 1fr);
  }
  .st-diagramSceneFigure[data-layout-target="narrow"]:is(.st-diagramSceneFigure--fullscreen, :fullscreen):has(> figcaption):has(.st-diagramSceneFigure-flowNavigator) {
    grid-template-rows: auto auto auto minmax(0, 1fr);
  }
  .st-diagramSceneFigure--fullscreenFallback {
    position: fixed;
    z-index: var(--st-component-diagramScene-fullscreenZIndex, var(--st-component-overlay-zIndex, 90));
  }
  .st-diagramSceneFigure--fullscreen .st-diagramSceneFigure-frame,
  .st-diagramSceneFigure:fullscreen .st-diagramSceneFigure-frame {
    height: 100%;
    min-height: 0;
  }
  .st-diagramSceneFigure--fullscreen .st-diagramSceneFigure-viewport,
  .st-diagramSceneFigure:fullscreen .st-diagramSceneFigure-viewport {
    max-height: none;
  }
  @media (prefers-reduced-motion: reduce) {
    .st-diagramSceneFigure-controls :global(button) {
      transition: none;
    }
  }
  .st-diagramSceneFigure-readout {
    color: var(--st-semantic-text-secondary);
    font-size: var(--st-component-button-anatomy-density-sm-fontSize, 0.875rem);
    font-variant-numeric: tabular-nums;
    min-width: var(--st-component-diagramScene-readoutMinWidth);
    text-align: center;
  }
  .st-diagramSceneFigure-frame {
    grid-column: 1 / -1;
    min-width: 0;
    width: 100%;
  }
  .st-diagramSceneFigure-viewport {
    /* The fit box: its height comes from the camera (inline). It scrolls
       only the axis the drawing overflows at the current zoom. */
    box-sizing: border-box;
    overflow: auto;
    position: relative;
    touch-action: pan-x pan-y;
    width: 100%;
  }
  .st-diagramSceneFigure-viewport:focus-visible {
    box-shadow: inset 0 0 0 var(--st-component-diagramCard-borderWidth) var(--st-component-iconButton-focusRing, var(--st-semantic-border-interactive));
    outline: none;
  }
  [data-scene-layout-pending] .st-diagramSceneFigure-viewport {
    cursor: progress;
  }
  .st-diagramSceneFigure-extent {
    /* Invisible touch targets must not extend the camera scroll range. */
    overflow: clip;
    min-height: 100%;
    min-width: 100%;
    position: relative;
  }
  .st-diagramSceneFigure-world {
    left: 0;
    position: absolute;
    top: 0;
    transform-origin: 0 0;
  }
  .st-diagramSceneFigure-node {
    position: absolute;
  }
  .st-diagramSceneFigure-label {
    align-items: center;
    box-sizing: border-box;
    color: var(--st-component-diagramCard-text, var(--st-semantic-text-primary));
    display: flex;
    font-family: var(--st-component-diagramCard-fontFamily, var(--st-font-sans, Inter, system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif));
    font-size: var(--st-component-diagramCard-bodyFontSize, 24px);
    height: 100%;
    line-height: var(--st-component-diagramCard-bodyLineHeight, 1.3);
    width: 100%;
  }
  .st-diagramSceneFigure-edges {
    height: var(--st-component-diagramCard-ruleHeight);
    left: 0;
    overflow: visible;
    pointer-events: none;
    position: absolute;
    top: 0;
    width: var(--st-component-diagramCard-ruleHeight);
  }
  .st-diagramSceneFigure-edge {
    fill: none;
    stroke: var(--st-component-diagramScene-edgeStroke, var(--st-semantic-border-strong));
    stroke-linejoin: round;
    stroke-width: var(--st-component-diagramZone-borderWidth, 1.5px);
    vector-effect: non-scaling-stroke;
  }
  .st-diagramSceneFigure-edge[data-connector-mode="r7"] {
    stroke: var(--st-component-diagramScene-linkStroke, var(--st-semantic-text-primary, #0f172a));
    stroke-width: var(--st-diagram-link-stroke-width, var(--st-component-diagramScene-linkStrokeWidth, 3.5px));
    vector-effect: none;
  }
  .st-diagramSceneFigure-edge[data-connector-mode="r7"][data-edge-arrowhead="none"] {
    stroke-width: var(--st-diagram-link-related-stroke-width, var(--st-component-diagramScene-linkRelatedStrokeWidth, 3.5px));
  }
  .st-diagramSceneFigure-edges[data-process-connectors] .st-diagramSceneFigure-edge[data-connector-mode="r7"] {
    stroke: var(--st-component-diagramScene-edgeStroke, var(--st-semantic-border-strong));
    stroke-width: var(--st-component-diagramScene-processStrokeWidth, 2.5px);
    vector-effect: non-scaling-stroke;
  }
  .st-diagramSceneFigure-edges[data-process-connectors] .st-diagramSceneFigure-edge[data-connector-mode="r7"][data-edge-emphasis="emphasis"] {
    stroke: var(--st-component-diagramScene-linkEmphasisStroke, var(--st-semantic-border-interactive));
    stroke-width: var(--st-component-diagramScene-processStrokeWidth, 2.5px);
    vector-effect: non-scaling-stroke;
  }
  .st-diagramSceneFigure-edge[data-connector-mode="r7"][data-edge-emphasis="emphasis"] {
    stroke: var(--st-component-diagramScene-linkEmphasisStroke, var(--st-semantic-border-interactive));
    stroke-width: var(--st-diagram-link-emphasis-stroke-width, var(--st-component-diagramScene-linkEmphasisStrokeWidth, 5px));
  }
  .st-diagramSceneFigure-edgeLabel {
    box-sizing: border-box;
    background: var(--st-component-diagramScene-labelSurface, var(--st-semantic-surface-raised));
    box-shadow: inset 0 0 0 var(--st-component-diagramScene-labelBorderWidth, 1px) var(--st-component-diagramScene-labelBorder, var(--st-semantic-border-subtle));
    align-items: center;
    color: var(--st-component-diagramScene-labelText, var(--st-semantic-text-primary));
    display: flex;
    flex-direction: column;
    font-family: var(--st-component-diagramCard-fontFamily, var(--st-font-sans, Inter, system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif));
    font-size: var(--st-component-diagramScene-edgeLabelFontSize, 18px);
    justify-content: center;
    line-height: var(--st-diagram-label-line-height, var(--st-component-diagramScene-edgeLabelLineHeight, 22px));
    pointer-events: none;
    position: absolute;
    white-space: nowrap;
  }
  /* Fitted-overview label sizing: r7 connectors and ERD role labels (12 px floor). */
  .st-diagramSceneFigure-edgeLabel[data-connector-mode="r7"],
  .st-diagramSceneFigure-edgeLabel[data-erd-label] {
    font-size: var(--st-diagram-overview-edge-label-size, var(--st-diagram-edge-label-size, var(--st-component-diagramScene-edgeLabelSize, var(--st-component-diagramScene-edgeLabelFontSize, 18px))));
    --st-diagram-edge-label-line-height: var(--st-diagram-overview-edge-label-line-height, var(--st-diagram-label-line-height, 22px));
    line-height: var(--st-diagram-edge-label-line-height);
  }
  .st-diagramSceneFigure-edgeLabel > span { display: block; flex: none; height: var(--st-diagram-edge-label-line-height, var(--st-diagram-label-line-height, 22px)); }
  /* DESIGN-r2 §8.1: an ERD pill is planned, not measured by the host. The host
     applies the planned typography (12/16 text, 8×4 padding, half-height
     radius) inside the planned box, so the painted pill equals the plan box:
     the SVG path, the Svelte host and the Vue host paint the same pill. */
  .st-diagramSceneFigure-edgeLabel[data-erd-pill] {
    align-items: center;
    border-radius: var(--st-diagram-erd-pill-radius, 999px);
    box-sizing: border-box;
    font-size: var(--st-diagram-erd-pill-font-size, 12px);
    justify-content: center;
    line-height: var(--st-diagram-erd-pill-line-height, 16px);
    padding: var(--st-diagram-erd-pill-padding-y, 4px) var(--st-diagram-erd-pill-padding-x, 8px);
  }
  .st-diagramSceneFigure-edgeLabel[data-erd-pill] > span { height: var(--st-diagram-erd-pill-line-height, 16px); }
  .st-diagramSceneFigure-bundleHeader { display: block; padding: var(--st-component-diagramScene-labelPadding, 4px); font-weight: 400; }
  .st-diagramSceneFigure-bundleRelation { display: flex; align-self: stretch; gap: var(--st-component-diagramScene-bundleMarkerGap, 6px); padding: var(--st-component-diagramScene-labelPadding, 4px); box-shadow: inset 0 var(--st-component-diagramScene-labelBorderWidth, 1px) 0 var(--st-component-diagramScene-labelBorder, var(--st-semantic-border-subtle)); }
  .st-diagramSceneFigure-bundleRelation div { display: flex; flex-direction: column; }
  .st-diagramSceneFigure-legend {
    background: var(--st-component-diagramScene-labelSurface, var(--st-semantic-surface-raised));
    border-radius: var(--st-diagram-legend-radius, 8px);
    box-shadow: inset 0 0 0 var(--st-component-diagramZone-borderWidth, 1.5px) var(--st-component-diagramScene-labelBorder, var(--st-semantic-border-subtle));
    box-sizing: border-box;
    color: var(--st-component-diagramScene-labelText, var(--st-semantic-text-primary));
    display: flex;
    flex-direction: column;
    font-family: var(--st-component-diagramCard-fontFamily, var(--st-font-sans, Inter, system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif));
    font-size: var(--st-diagram-legend-font-size, var(--st-component-diagramScene-edgeLabelSize, var(--st-component-diagramScene-edgeLabelFontSize, 18px)));
    gap: var(--st-diagram-legend-header-gap);
    line-height: var(--st-diagram-label-line-height, var(--st-component-diagramScene-edgeLabelLineHeight, 22px));
    padding: var(--st-diagram-legend-padding);
    position: absolute;
  }
  .st-diagramSceneFigure-legend > details > summary {
    cursor: pointer;
    list-style: none;
    justify-content: space-between;
    margin-bottom: var(--st-diagram-legend-header-gap);
  }
  .st-diagramSceneFigure-legend:has(> details:not([open])) {
    max-inline-size: var(--st-diagram-legend-collapsed-size, 44px);
    max-block-size: var(--st-diagram-legend-collapsed-size, 44px);
    padding: 0;
  }
  .st-diagramSceneFigure-legend > details:not([open]) > summary {
    block-size: 100%;
    justify-content: center;
    border: 0;
  }
  .st-diagramSceneFigure-legend > details:not([open]) > summary > span { display: none; }
  .st-diagramSceneFigure-legendKey { gap: var(--st-spacing-2, 8px); }
  .st-diagramSceneFigure-legendKeySwatch {
    border: var(--st-component-diagramScene-labelBorderWidth, 1px) solid var(--st-semantic-border-default, #94a3b8);
    border-radius: var(--st-radius-sm, 4px);
    box-sizing: border-box;
    display: inline-block;
    flex: none;
    height: var(--st-diagram-legend-swatch-height, 16px);
    width: var(--st-spacing-6, 24px);
  }
  .st-diagramSceneFigure-authoredCombined {
    border-top: var(--st-component-diagramScene-labelBorderWidth, 1px) solid var(--st-component-diagramScene-labelBorder, var(--st-semantic-border-subtle));
    box-sizing: border-box;
    font-family: var(--st-component-diagramCard-fontFamily, var(--st-font-sans, Inter, system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif));
    font-size: var(--st-diagram-legend-font-size, var(--st-component-diagramScene-edgeLabelSize, 18px));
    padding-top: max(0px, calc(var(--st-diagram-legend-row-gap, 6px) - var(--st-component-diagramScene-labelBorderWidth, 1px)));
    position: absolute;
  }
  .st-diagramSceneFigure-legendTitle {
    align-items: center;
    border-bottom: var(--st-component-diagramScene-labelBorderWidth, 1px) solid var(--st-component-diagramScene-labelBorder, var(--st-semantic-border-subtle));
    box-sizing: border-box;
    display: flex;
    flex: none;
    font-weight: var(--st-component-diagramCard-titleFontWeight, 700);
    height: var(--st-diagram-legend-header-height);
    white-space: nowrap;
  }
  .st-diagramSceneFigure-legendList {
    display: flex;
    flex-direction: column;
    gap: var(--st-diagram-legend-row-gap);
    list-style: none;
    margin: 0;
    padding: 0;
  }
  .st-diagramSceneFigure-legendItem {
    align-items: center;
    box-sizing: border-box;
    display: flex;
    flex: none;
    gap: var(--st-diagram-legend-swatch-gap);
    height: var(--st-diagram-legend-row-height);
    white-space: nowrap;
  }
  .st-diagramSceneFigure-legendSwatch {
    flex: none;
    height: var(--st-diagram-legend-swatch-height);
    overflow: visible;
    width: var(--st-diagram-legend-swatch-width);
  }
  .st-diagramSceneFigure-legendLabel { white-space: nowrap; }
</style>
