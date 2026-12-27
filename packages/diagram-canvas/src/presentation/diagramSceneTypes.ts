import type { LayoutOptions, LayoutHints, LayoutMetrics, LayoutResult, LineMeasurer, RowPackOptions } from '../index.js';
import type { CardLineMeasure, DiagramGlyphPaths } from './diagramCardModel.js';
import type { StepChange, EffectiveTarget } from './flowModel.js';
import type { LegendEntityMarkKind, LinkLegendAnchor } from './linkLegend.js';
import type { SceneDocument, SceneView, ScenePresentation, SceneOccurrenceRef, SceneLayoutCache, DiagramSceneSize } from './diagramSceneModel.js';
  export interface DiagramSceneFigureLabels {
    "navigator": string;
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
    portrait?: string | true;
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
    memberCount?: { one?: string; other?: string };
    /** Localized fallback label for containment relations without an explicit edge label (DE-1b). */
    contains?: string;
    /** Heading for the automatic link-style legend strip (DE-2). */
    legend?: string;
    /** Override individual conditional status rows in the automatic link legend. */
    legendMarks?: Readonly<Partial<Record<LegendEntityMarkKind, string>>>;
    /** Captions for generated atlas container kickers, keyed by semantic type. */
    containerTypes?: Readonly<Record<string, string>>;
    /** Captions for atlas relationships without an authored label, keyed by type ID. */
    relationTypes?: Readonly<Record<string, string>>;
    /** Captions for ArchiMate elements without an authored kicker, keyed by type ID. */
    archimateElementTypes?: Readonly<Record<string, string>>;
    /** Captions for ArchiMate relationships without an authored label, keyed by type ID. */
    archimateRelationshipTypes?: Readonly<Record<string, string>>;
    /** Generic captions for ArchiMate types with no verified term in the selected locale. */
    archimateElement?: string;
    archimateRelationship?: string;
    /** Visible alert for a layout refusal. The diagnostic code remains available to the host. */
    unavailable?: (code: string) => string;
    zoomReadout?: (percent: number) => string;
    editorEntryUnavailable?: string;
    editorSlotUnavailable?: string;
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
    authoredGeometry?: LayoutOptions["authoredGeometry"];
    registry: LayoutOptions["registry"];
    bindings?: LayoutOptions["bindings"];
    presentation: ScenePresentation;
    linkBridges?: import("./linkBridges.js").LinkBridges;
    /** Declaration order (`rootOrder`, `ordering[parent]`) and the other layout hints. */
    hints?: LayoutHints;
    /** Runtime token numbers for the engine (gaps, caps). */
    metrics?: Partial<LayoutMetrics>;
    rowPack?: RowPackOptions;
    /** L-R7 report width. The measured path never re-packs on it (D-3). */
    targetWidth?: number;
    /**
     * Portrait 9:16 phone layout (DS-1): re-runs the layout at the phone
     * column width (390 px) instead of the wide default, so the engine narrow
     * path (narrowCards, phone restack, reading floor) engages. Bindable; the
     * toolbar toggle writes it. Default: on when the measured frame is at most
     * 480 px wide, off otherwise. `undefined` lets the figure decide from the
     * frame; a boolean pins the mode either way.
     */
    portrait?: boolean;
    /** Card text measurer, shared by the cards, the zones and the layout. */
    measure?: CardLineMeasure;
    iconBindings?: import("./diagramSceneModel.js").SceneIconBindings;
    strictIcons?: boolean;
    /** Selectable start parity for alternating zone depth surfaces (`0` default, `1` flipped). */
    depthParityStart?: 0 | 1;
    /** Automatic link-style legend anchor (`"right"` default; `"none"` suppresses; single-style scenes never emit one). */
    legend?: LinkLegendAnchor;
    /** Optional custom labels for automatic link-style legend entries, keyed by `linkStyleKey(...)`. */
    legendLabels?: Readonly<Record<string, string>>;
    /** View-level category palette overrides (`category` -> palette slot, token, or CSS colour). */
    palette?: Readonly<Record<string, string>>;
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
    /** Language of generated labels. Accepts en/fr language tags and defaults to the page language, then English. */
    locale?: string | undefined;
    /** Host language available during SSR and hydration, after the figure locale. */
    hostLocale?: string | undefined;
    labels?: Partial<DiagramSceneFigureLabels>;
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
  }
