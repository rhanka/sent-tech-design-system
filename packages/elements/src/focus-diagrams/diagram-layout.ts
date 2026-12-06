import { layoutCard, layoutZone, defaultCardMeasure, sceneCardMeasure, type CardDiagnostic, type ZoneDiagnostic } from "@sentropic/diagram-canvas/diagramCardModel";
import {
  DIAGRAM_PRESENTATION_V2_CONTRACT_PIN,
  layoutScene,
  lowerLayoutHintsV2,
  shippedSceneBindings,
  shippedSceneRegistry,
  type SceneDocument,
  type SceneLayoutInput,
  type SceneOccurrenceRef,
} from "@sentropic/diagram-canvas/focus-bridge";
import { cardLineMeasurer, projectCardProps, projectZoneProps, renderSceneSvg } from "@sentropic/diagram-canvas/diagram-render";
import { DossierDiagramError, readEntityProposed, readFocusHintsExtension, readFocusPresentationExtension } from "./diagram-source.js";

/** Pinned column width for Focus `process@1` diagrams (72ch column, scale >= 0.9 under P-R1). */
export const FOCUS_PROCESS_TARGET_WIDTH = 640;

/** Narrow viewport width (< 900 px) for static responsive diagram variants, aligned with PHONE_MAX_WIDTH. */
export const FOCUS_NARROW_TARGET_WIDTH = 390;

const measure = sceneCardMeasure(defaultCardMeasure);
const measureLines = cardLineMeasurer(measure);
const processMeasureLines: SceneLayoutInput["measureLines"] = (request) => {
  const layout = measureLines(request);
  if (request.role !== "edge-label" || layout.width === 0) return layout;
  // Pad static edge-label boxes so fallback sans fonts (e.g. DejaVu/Liberation
  // Sans on Linux) stay inside their label rect at 12 px scaled height.
  return { ...layout, width: layout.width + 8, height: layout.height + 6 };
};
const layoutFailures = new Set([
  "label-unplaced",
  "label-budget-exhausted",
  "route-obstructed",
  "route-spacing-conflict",
  "channel-unresolved",
  "channel-capacity-exceeded",
  "docking-overflow",
]);

/** Zone frame padding the engine reserves on each side of the cards it holds. */
const ZONE_CARD_INSET = 4;

interface DiagramBox {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

interface DiagramGeometryDiagnostic {
  readonly code: "card-outside-zone" | "zone-outside-viewbox" | "label-outside-viewbox" | "viewbox-over-target-width";
  readonly path: string;
  readonly message: string;
  readonly entityId?: string;
}

/**
 * Margin the static renderer frames the scene bounds with, in world px
 * (`bounds.width + 2 * margin`). The narrow layout budgets its own gutters — 380
 * zone frame plus the 8 px bypass channel on each side — so the frame adds none.
 */
export const DIAGRAM_FRAME_MARGIN = 0;

/**
 * Width the viewBox of a narrow drawing may declare, in world px.
 *
 * This is the contract the variant promises the host, not a render budget. A
 * phone view is painted inside a phone frame; a viewBox wider than that frame is
 * the drawing the phone then scales down. Review 420 R2 measured exactly that on
 * the owner's dossier: the column stacked, but the routing channels of the eight
 * cross-zone numbered flows were laid in the gutters beside it, so the narrow
 * variant declared a 1251 px viewBox and a 390 px phone painted it at 31 % — the
 * owner's original complaint.
 *
 * The budget is the narrow column plus the two 8 px bypass channels the engine
 * routes beside it (a folded span-2/3 bypass shares the 380..395 gutter of the
 * 380 px zone frame, see the narrow folded note in `drawDossierDiagram`). No set
 * of authored hints reaches it on a cross-zone dossier (the engine's sibling-zone
 * gutter is a fixed 96 px token and its edge labels are laid in a 400 px band,
 * both pinned in `@sentropic/diagram-canvas`), so the variant refuses such a
 * drawing instead of shipping it scaled.
 */
export const FOCUS_NARROW_MAX_VIEWBOX_WIDTH = FOCUS_NARROW_TARGET_WIDTH + 10;

const containsBox = (outer: DiagramBox, inner: DiagramBox, inset: number): boolean =>
  inner.x >= outer.x + inset - 0.5
  && inner.y >= outer.y - 0.5
  && inner.x + inner.width <= outer.x + outer.width - inset + 0.5
  && inner.y + inner.height <= outer.y + outer.height + 0.5;

/**
 * Geometry guard over the drawn scene (narrow view, owner report 03/12).
 *
 * The engine's own sweep only reports the overflow it models inside a card or a
 * zone; it never checks that a card stays inside the frame that holds it, nor
 * that the drawing fits the viewport the variant claims. Both failures shipped
 * to the owner as a phone view: zone frames sized for one column with the cards
 * left on two, a second column past the frame and past the viewport, and an
 * 885 px drawing announced as `data-viewport-width="390"` and painted at 30 %.
 * Measuring the finished scene keeps the refusal independent of which engine
 * (or engine snapshot) produced the drawing.
 *
 * Review 420 R2 added the last measure: a narrow variant whose viewBox is wider
 * than the width it asked for. The owner's dossier stacked its zones on one
 * column and still declared a 1251 px viewBox, because the routing channels of
 * the cross-zone numbered flows were laid outside the column; the host scaled
 * the drawing to 31 % instead of refusing it. The measure is the declared width
 * {@link FOCUS_NARROW_MAX_VIEWBOX_WIDTH}, never the scale the frame applies
 * afterwards.
 */
export function diagramGeometryDiagnostics(
  drawing: SceneDrawing,
  options?: { readonly targetWidth?: number },
): DiagramGeometryDiagnostic[] {
  const { scene } = drawing;
  const bounds = scene.bounds;
  const view = drawing.result.status === "laid-out" ? drawing.result.view : undefined;
  if (bounds === undefined || view === undefined) return [];
  const diagnostics: DiagramGeometryDiagnostic[] = [];
  const targetWidth = options?.targetWidth;
  if (targetWidth !== undefined) {
    const budget = targetWidth <= FOCUS_NARROW_TARGET_WIDTH ? FOCUS_NARROW_MAX_VIEWBOX_WIDTH : targetWidth;
    // The engine reports the painted extent (zones, cards, routes, labels) and
    // the renderer frames it with one margin on each side.
    const declaredWidth = bounds.width + 2 * DIAGRAM_FRAME_MARGIN;
    if (declaredWidth > budget + 0.5) {
      diagnostics.push({
        code: "viewbox-over-target-width",
        path: "scene.bounds",
        message: `the drawing declares a ${Math.round(declaredWidth)} px viewBox for a ${targetWidth} px variant `
          + `(at most ${budget} px): a routing channel or a label is laid outside the column`,
      });
    }
  }
  const zones = scene.nodes.filter((node) => node.kind === "zone" && !node.collapsed);
  const zoneByOccurrence = new Map(zones.map((zone) => [zone.occurrence, zone] as const));
  const zoneByEntity = new Map(zones.map((zone) => [zone.entity, zone] as const));
  // Containment comes from the view's own fold groups, never from proximity: a
  // card laid out beside its frame is exactly what must refuse.
  const parentOf = (id: SceneOccurrenceRef): SceneOccurrenceRef | undefined => {
    const occurrence = view.entityOccurrences[id];
    const group = occurrence?.group === undefined ? undefined : view.groups[occurrence.group];
    const parent = group?.occurrence;
    return parent === undefined || view.entityOccurrences[parent] === undefined ? undefined : parent;
  };
  const homeOf = (occurrence: SceneOccurrenceRef): (typeof zones)[number] | undefined => {
    const seen = new Set<string>();
    for (let current: SceneOccurrenceRef | undefined = occurrence; current !== undefined && !seen.has(current);) {
      seen.add(current);
      const direct = zoneByOccurrence.get(current);
      if (direct !== undefined) return direct;
      current = parentOf(current);
    }
    return undefined;
  };
  for (const node of scene.nodes) {
    if (node.kind !== "card") continue;
    const zone = homeOf(node.occurrence) ?? zoneByEntity.get(node.entity);
    if (zone === undefined) continue;
    if (containsBox(zone.rect, node.rect, ZONE_CARD_INSET)) continue;
    diagnostics.push({
      code: "card-outside-zone",
      path: `nodes.${node.occurrence}`,
      entityId: node.entity,
      message: `card ${node.occurrence} leaves the frame of ${zone.occurrence} `
        + `(${node.rect.x}..${node.rect.x + node.rect.width} vs ${zone.rect.x}..${zone.rect.x + zone.rect.width})`,
    });
  }
  // A frame or a label painted outside the declared viewport is missing on the
  // phone, whichever edge it crossed: the shipped defect ran past the right
  // edge, and a centring shift past the left one is the same bug.
  const edges = [
    { edge: "left", start: bounds.x, lower: true },
    { edge: "top", start: bounds.y, lower: true },
    { edge: "right", start: bounds.x + bounds.width, lower: false },
    { edge: "bottom", start: bounds.y + bounds.height, lower: false },
  ] as const;
  /** The viewBox edges a box crosses, one entry per violated edge. */
  const crossings = (box: DiagramBox): { edge: string; low: number; high: number; start: number }[] =>
    edges.flatMap(({ edge, start, lower }) => {
      const horizontal = edge === "left" || edge === "right";
      const low = horizontal ? box.x : box.y;
      const high = low + (horizontal ? box.width : box.height);
      const past = lower ? low < start - 0.5 : high > start + 0.5;
      return past ? [{ edge, low, high, start }] : [];
    });
  for (const zone of zones) {
    for (const { edge, low, high, start } of crossings(zone.rect)) {
      diagnostics.push({
        code: "zone-outside-viewbox",
        path: `nodes.${zone.occurrence}`,
        entityId: zone.entity,
        message: `zone ${zone.occurrence} crosses the viewBox ${edge} edge (${low}..${high} vs ${start})`,
      });
    }
  }
  // Labels are painted too: a flow label past the viewport is clipped text on
  // the phone, the same loss as a card or a frame left outside.
  for (const label of scene.labels) {
    for (const { edge, low, high, start } of crossings(label.box)) {
      diagnostics.push({
        code: "label-outside-viewbox",
        path: `labels.${label.occurrence}`,
        message: `label ${label.occurrence} crosses the viewBox ${edge} edge (${low}..${high} vs ${start})`,
      });
    }
  }
  return diagnostics;
}

const PRESENTATION_CONTRACT_PIN: SceneLayoutInput["presentation"]["contractPin"] = {
  id: "diagram-presentation",
  version: "1",
  contentDigest: "74dadb9c31fff7653ca31692d8db3cfea782baea8d9268a3c20982ea8ab0aeae",
};

// r7 creates fold groups only for types marked as containers. generic@1
// describes containment but omits that flag. Declare the foldable generic@1
// profile and its pinned legacy binding without importing diagram-core in the
// design-system layer.
const foldableGenericProfile: NonNullable<ReturnType<SceneLayoutInput["registry"]["get"]>> = {
  id: "generic@1",
  name: "generic",
  version: 1,
  completeness: "complete",
  entityTypes: [
    {
      id: "node",
      label: "Node",
      attributes: [
        { name: "name", kind: "text", required: true, maxLength: 200 },
        { name: "state", kind: "enum", values: ["draft", "active", "retired"] },
        { name: "weight", kind: "quantity", units: ["unit"] },
        { name: "duration", kind: "quantity", units: ["s", "min", "h"] },
        { name: "createdAt", kind: "date" },
        { name: "pinned", kind: "boolean" },
        { name: "tags", kind: "collection", item: { kind: "text", maxLength: 40 }, maxItems: 8 },
        { name: "owner", kind: "reference", refKind: "entity" },
      ],
    },
    {
      id: "container",
      label: "Container",
      container: true,
      attributes: [
        { name: "name", kind: "text", required: true, maxLength: 200 },
        { name: "collapsed", kind: "boolean" },
      ],
    },
  ],
  portTypes: [
    {
      id: "port",
      label: "Port",
      directions: ["in", "out", "inout"],
      attributes: [{ name: "label", kind: "text", maxLength: 80 }],
    },
  ],
  relationTypes: [
    {
      id: "link",
      label: "Link",
      direction: "directed",
      roles: [
        { role: "source", cardinality: { min: 1, max: 1 }, targets: ["entity", "port"] },
        { role: "target", cardinality: { min: 1, max: 1 }, targets: ["entity", "port"] },
      ],
      attributes: [
        { name: "label", kind: "text", maxLength: 120 },
        { name: "weight", kind: "quantity", units: ["unit"] },
      ],
    },
    {
      id: "contains",
      label: "Contains",
      direction: "directed",
      roles: [
        { role: "parent", cardinality: { min: 1, max: 1 }, targets: ["entity"], entityTypes: ["container"] },
        { role: "child", cardinality: { min: 1, max: 1 }, targets: ["entity"] },
      ],
      hierarchy: {
        id: "containment",
        shape: "tree",
        parentRole: "parent",
        childRole: "child",
      },
    },
    {
      id: "association",
      label: "Association",
      direction: "undirected",
      roles: [
        { role: "member", cardinality: { min: 2, max: 8 }, targets: ["entity"] },
      ],
      attributes: [{ name: "label", kind: "text", maxLength: 120 }],
    },
  ],
  constraints: [
    { kind: "acyclic-hierarchy", hierarchyId: "containment" },
    { kind: "unique-attribute", entityType: "container", attribute: "name" },
    { kind: "max-entities-of-type", entityType: "container", max: 64 },
  ],
  limits: {
    maxEntities: 100_000,
    maxRelations: 500_000,
    maxEndpointsPerRelation: 8,
  },
  notes: [
    "Foldable generic@1 profile for Focus dossier diagrams.",
  ],
};

const isProcessScene = (scene: SceneDocument): boolean =>
  scene.profileRefs.length === 1 && scene.profileRefs[0] === "process@1";
const isDataflowScene = (scene: SceneDocument): boolean =>
  scene.profileRefs.length === 1 && scene.profileRefs[0] === "dataflow@1";
const isSequenceScene = (scene: SceneDocument): boolean =>
  scene.profileRefs.length === 1 && scene.profileRefs[0] === "sequence@1";
const isStateScene = (scene: SceneDocument): boolean =>
  scene.profileRefs.length === 1 && scene.profileRefs[0] === "state@1";
const isFlowScene = (scene: SceneDocument): boolean =>
  isProcessScene(scene) || isDataflowScene(scene) || isStateScene(scene);

export const focusSceneRegistry: SceneLayoutInput["registry"] = {
  get: (id) => (id === "generic@1" ? foldableGenericProfile : shippedSceneRegistry.get(id)),
  has: (id) => id === "generic@1" || shippedSceneRegistry.has(id),
  list: () => ["generic@1", ...shippedSceneRegistry.list().filter((id) => id !== "generic@1")],
};

export const focusSceneBindings: NonNullable<SceneLayoutInput["bindings"]> = {
  schemaVersion: "1",
  rows: [
    {
      profileId: "generic@1",
      profilePin: {
        id: "generic@1",
        version: 1,
        contentDigest: "a003981971bdf75b50f455f19d701130c81fd896aeb7f4b0f0f9fe49dd874b8a",
      },
      declarationAdapter: "legacy-constraints@1",
    },
    ...shippedSceneBindings.rows,
  ],
};

const localIdOf = (ref: string): string => ref.slice(ref.indexOf(":") + 1);
const occurrenceRef = (id: string): SceneOccurrenceRef => `occurrence:${id}` as SceneOccurrenceRef;

const defaultFormForEntity = (type: string): "card" | "container" | "legend" | "legend-key" => {
  if (type === "container" || type === "grouping") return "container";
  if (type === "legend") return "legend";
  if (type === "legend-key") return "legend-key";
  return "card";
};

const defaultTitleForEntity = (entity: SceneDocument["entities"][string]): string => {
  const nameAttr = entity.attributes["name"];
  if (nameAttr?.kind === "text") return nameAttr.value;
  if (entity.type === "junction") {
    const opAttr = entity.attributes["operator"];
    if (opAttr?.kind === "enum") return opAttr.value.toUpperCase();
  }
  return entity.id;
};

type DossierDiagramLayout = Omit<SceneLayoutInput, "collapsed"> & { containers: SceneOccurrenceRef[] };

type SceneDrawing = ReturnType<typeof renderSceneSvg>;
type DossierDiagramDrawing = SceneDrawing & {
  diagnostics: (CardDiagnostic | ZoneDiagnostic | SceneDrawing["result"]["warnings"][number])[];
};

export function dossierDiagramLayout(scene: SceneDocument): DossierDiagramLayout {
  const processScene = isFlowScene(scene);
  const presExt = processScene ? undefined : readFocusPresentationExtension(scene);
  const hintsExt = processScene ? undefined : readFocusHintsExtension(scene);
  const useV2Presentation = presExt !== undefined;
  const defaultAnatomy = useV2Presentation ? (presExt.anatomy ?? "v2") : undefined;
  const defaultAlign = useV2Presentation ? presExt.align : undefined;

  const entities: SceneLayoutInput["presentation"]["entities"] = processScene
    ? {}
    : Object.fromEntries(
        Object.values(scene.entities).map((entity) => {
          const occ = occurrenceRef(`e.${localIdOf(entity.id)}`);
          const override = presExt?.entities?.[occ] ?? presExt?.entities?.[entity.id];
          const form = override?.form ?? defaultFormForEntity(entity.type);
          const anatomy = override?.anatomy ?? defaultAnatomy;
          const align = anatomy === "v2" ? (override?.align ?? defaultAlign) : undefined;
          const title = override?.text?.title ?? defaultTitleForEntity(entity);
          const text = override?.text === undefined ? { title } : { title, ...override.text };
          return [
            occ,
            {
              form,
              text,
              ...(anatomy === undefined ? {} : { anatomy }),
              ...(align === undefined ? {} : { align }),
              ...(override?.icon === undefined ? {} : { icon: override.icon }),
              ...(override?.categoryRef === undefined ? {} : { categoryRef: override.categoryRef as SceneDocument["entities"][string]["id"] }),
              // `status: "proposed"` reaches the renderer as the neutral
              // `proposed` flag: dashed box border plus the « Proposé » legend
              // mark. `existing` (or absent) stays solid.
              ...(readEntityProposed(override?.status) === true ? { proposed: true } : {}),
            },
          ];
        }),
      );
  const containers = processScene
    ? []
    : Object.entries(entities)
        .filter(([, entity]) => entity.form === "container").map(([id]) => id as SceneOccurrenceRef);
  const normalizedLegends = presExt?.legends === undefined
    ? {}
    : Object.fromEntries(
        Object.entries(presExt.legends).map(([key, value]) => [
          key.startsWith("entity:") ? occurrenceRef(`e.${localIdOf(key)}`) : key,
          value,
        ]),
      );
  const presentation: SceneLayoutInput["presentation"] = {
    contractPin: useV2Presentation ? DIAGRAM_PRESENTATION_V2_CONTRACT_PIN : PRESENTATION_CONTRACT_PIN,
    entities,
    legends: normalizedLegends,
    categoryTokens: presExt?.categoryTokens ?? [],
    ...(presExt?.relations === undefined ? {} : { relations: presExt.relations }),
  };
  const hints = hintsExt === undefined ? undefined : lowerLayoutHintsV2(hintsExt);
  return {
    document: scene,
    registry: focusSceneRegistry,
    bindings: focusSceneBindings,
    presentation,
    measureLines: processScene ? processMeasureLines : measureLines,
    containers,
    ...(hints === undefined ? {} : { hints }),
    legend: presExt?.legend ?? "none" as const,
    ...(presExt?.legendTitle === undefined ? {} : { legendTitle: presExt.legendTitle }),
    ...(presExt?.legendLabels === undefined ? {} : { legendLabels: presExt.legendLabels }),
    ...(presExt?.palette === undefined ? {} : { palette: presExt.palette }),
    ...(presExt?.depthParityStart === undefined ? {} : { depthParityStart: presExt.depthParityStart }),
    ...(processScene ? { targetWidth: FOCUS_PROCESS_TARGET_WIDTH } : {}),
  };
}

export function drawDossierDiagram(
  sectionId: string, title: string, layout: DossierDiagramLayout, collapsed: readonly SceneOccurrenceRef[],
): DossierDiagramDrawing {
  const input = { ...layout, collapsed };
  let drawing: SceneDrawing;
  try {
    // renderSceneSvg uses layoutScene and resolveScene for the drawing.
    drawing = renderSceneSvg(input, isFlowScene(layout.document) ? { title } : { title, measure });
  } catch (error) {
    const result = layoutScene(input);
    if (result.status === "laid-out") throw error;
    throw new DossierDiagramError(sectionId, "diagram-layout-refused", "The DS engine refused the scene",
      [...result.refusals, ...result.diagnostics]);
  }
  // A sequence paints a self-contained time-space matrix: there is no card to
  // overflow, so the card-overflow sweep below does not apply.
  if (isSequenceScene(layout.document)) {
    const warnings = drawing.result.warnings.filter(({ code }) => layoutFailures.has(code) || code.endsWith("-overflow"));
    return { ...drawing, diagnostics: warnings };
  }
  const diagnostics = drawing.scene.nodes.flatMap((node) => {
    if (node.kind === "process" || node.kind === "erd") return [];
    const options = { entityId: node.entity };
    const projected = node.kind === "zone"
      ? projectZoneProps(node.presentation, {
        ...options, collapsed: node.collapsed, width: node.rect.width, height: node.rect.height,
      })
      : projectCardProps(node.presentation, options);
    if (projected.kind === "label") return [];
    const overflow = projected.kind === "zone"
      ? layoutZone({ ...projected.props, autoSize: true }, measure).diagnostics
      : layoutCard({ ...projected.props, height: node.rect.height, autoSize: true }, measure).diagnostics;
    return [...overflow].filter((item) => item.code === "card-overflow" || item.code === "zone-overflow");
  });
  const warnings = drawing.result.warnings.filter(({ code }) => layoutFailures.has(code) || code.endsWith("-overflow"));
  return { ...drawing, diagnostics: [...diagnostics, ...warnings] };
}

/**
 * Derived single-column stacks for the narrow variant (owner report 03/12).
 *
 * The narrow view expects the cards of a zone to pile up in one column inside
 * their frame. The engine only stacks a zone the author hinted with
 * `stacks: { axis: "column" }`: without it the zone interior packs rows, the
 * second column leaves the frame sized for one, and the layout either overflows
 * the phone budget or refuses the scene (owner's dossier: cards at x = 16/460/904
 * in 380 px frames). Deriving the hint here keeps the expectation a property of
 * the narrow variant instead of a requirement on every authored dossier.
 *
 * An authored `stacks` entry always wins, on either axis: only zones the author
 * left unstacked are derived. Each derived entry is keyed by the zone's entity
 * reference, the key the engine reads (`composition.stacks[id]`), and a stack
 * reads its children from the placement order, so every zone keeps the order it
 * authored.
 */
function narrowZoneStacks(
  hints: NonNullable<DossierDiagramLayout["hints"]>,
  containers: readonly SceneOccurrenceRef[],
): NonNullable<DossierDiagramLayout["hints"]> {
  const composition = hints.composition;
  // `lowerLayoutHintsV2` always lowers a stage-columns dossier to a full
  // composition; a hints payload without one has no zone to stack.
  if (composition === undefined) return hints;
  const authored = composition.stacks;
  const derived: Record<string, { readonly axis: "column" }> = {};
  for (const occurrence of containers) {
    // A container occurrence is `occurrence:e.<localId>`; hints key the entity
    // it stands for, `entity:<localId>`. Reversing `occurrenceRef` keeps the two
    // in step instead of hand-slicing the prefixes.
    const localId = localIdOf(occurrence);
    const entity = `entity:${localId.startsWith("e.") ? localId.slice(2) : localId}`;
    if (authored[entity as keyof typeof authored] !== undefined) continue;
    derived[entity] = { axis: "column" };
  }
  return {
    ...hints,
    composition: { ...composition, stacks: { ...authored, ...derived } },
  };
}

export function prepareDossierDiagram(
  sectionId: string,
  title: string,
  scene: SceneDocument,
  options?: { readonly targetWidth?: number },
): { layout: DossierDiagramLayout; expanded: DossierDiagramDrawing; folded: DossierDiagramDrawing } {
  const baseLayout = dossierDiagramLayout(scene);
  const targetLayout = options?.targetWidth === undefined ? baseLayout : { ...baseLayout, targetWidth: options.targetWidth };
  const layout = narrowVariantLayout(targetLayout);
  const expanded = drawChecked(sectionId, title, layout, []);
  const folded = layout.containers.length === 0
    ? expanded
    : drawChecked(sectionId, title, layout, layout.containers);
  return { layout, expanded, folded };
}

/**
 * Layout of one variant: the authored layout, with the single-column stacks the
 * narrow view expects.
 *
 * Narrow means the variant asked for a phone width (`targetWidth` at or below
 * `FOCUS_NARROW_TARGET_WIDTH`). It gets the derived single-column stacks the
 * owner report turned into a property of the variant, so the cards of a zone
 * pile up inside the one frame the narrow view draws.
 *
 * Those stacks only govern the *inside* of a zone. The gutters between zones
 * stay the engine's: a cross-zone flow routes in a channel the engine sizes from
 * the flow-label band, outside the column (`diagramGeometryDiagnostics` refuses
 * such a drawing rather than shipping it scaled). Routing those channels inside
 * a 390 px column is a `@sentropic/diagram-canvas` change — `zoneGutter` is
 * fixed in `resolveBoundaryGap` and `narrowZoneMax` pins zone frames to
 * `targetWidth - 10` — not something this module can shape.
 */
function narrowVariantLayout(layout: DossierDiagramLayout): DossierDiagramLayout {
  const targetWidth = layout.targetWidth;
  const narrow = targetWidth !== undefined && targetWidth <= FOCUS_NARROW_TARGET_WIDTH;
  if (!narrow || layout.hints === undefined) return layout;
  return { ...layout, hints: narrowZoneStacks(layout.hints, layout.containers) };
}

/**
 * Draw one state of the narrow-aware layout and hold it to the contract the
 * variant promises: the author's text on an r7 dossier, no blocking engine
 * diagnostic, and — for a variant claiming a phone viewport — a drawing that
 * fits that viewport with every card inside its frame.
 *
 * A drawing that cannot satisfy that is refused, never shipped as the phone
 * view and scaled to a fraction of its designed size.
 */
function drawChecked(
  sectionId: string,
  title: string,
  layout: DossierDiagramLayout,
  collapsed: readonly SceneOccurrenceRef[],
): DossierDiagramDrawing {
  const drawn = drawDossierDiagram(sectionId, title, layout, collapsed);
  // Narrow means the variant claimed a phone viewport, whether or not the engine
  // restacked it: the host paints a phone-width frame either way.
  const declaresViewport = layout.targetWidth !== undefined;
  const narrow = declaresViewport && layout.targetWidth <= FOCUS_NARROW_TARGET_WIDTH;
  if (drawn.scene.r7Connectors) {
    for (const [occurrence, { form, text }] of Object.entries(layout.presentation.entities)) {
      if (form !== "card" && form !== "container") continue;
      const description = form === "container" ? "subtitle" : "body";
      const missing = (["kicker", "title", description] as const).filter((field) => !text[field]?.trim());
      if (missing.length > 0) {
        throw new DossierDiagramError(sectionId, "diagram-layout-refused",
          `R7 ${form} ${occurrence} requires non-empty ${missing.join(" and ")} text`);
      }
    }
  }
  // Narrow phone column (defect A F1/F4): 380 px zones keep two-line titles,
  // span-2/3 folded bypasses share the 15 px gutter (380..395) to stay in
  // budget (0..395, viewBox 399). Labels that still find no segment stay
  // unplaced rather than widening past 430 px; the viewBox governs.
  const blocking = narrow
    ? drawn.diagnostics.filter((d) => (d as { code?: string }).code !== "label-unplaced")
    : drawn.diagnostics;
  if (blocking.length !== 0) {
    throw new DossierDiagramError(sectionId, "diagram-layout-refused",
      `The DS engine reported ${blocking.map(({ code }) => code).join(", ")}`, blocking);
  }
  // A variant that declares a viewport must fit it; the card-containment sweep
  // is the narrow one, the desktop grid legitimately scrolls. A process scene
  // paints a time-space matrix the host pans at any width, so the width measure
  // is the grid scenes' one.
  if (declaresViewport && !isFlowScene(layout.document)) {
    const geometry = diagramGeometryDiagnostics(drawn, { targetWidth: layout.targetWidth })
      .filter(({ code }) => narrow || code === "viewbox-over-target-width");
    if (geometry.length !== 0) {
      throw new DossierDiagramError(sectionId, "diagram-layout-refused",
        `The DS narrow layout does not fit its viewport: ${[...new Set(geometry.map(({ code }) => code))].join(", ")}`,
        geometry);
    }
  }
  return drawn;
}

