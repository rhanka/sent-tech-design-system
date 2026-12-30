import { isNarrowLayoutWidth } from "@sentropic/diagram-canvas";
import {
  baselineOf,
  CARD_GEOMETRY,
  defaultCardMeasure,
  lineBoxHeight,
  sceneCardMeasure,
  type CardDiagnostic,
  type CardLayout,
  type ZoneDiagnostic,
  type ZoneLayout,
} from "@sentropic/diagram-canvas/diagramCardModel";
import {
  architectureLinks,
  missingR7EntityFields,
  DIAGRAM_PRESENTATION_V2_CONTRACT_PIN,
  layoutScene,
  lowerLayoutHintsV2,
  shippedSceneBindings,
  shippedSceneRegistry,
  type SceneDocument,
  type SceneLayoutInput,
  type SceneOccurrenceRef,
} from "@sentropic/diagram-canvas/focus-bridge";
import {
  ARCHIMATE_SCENE_METRICS,
  cardLineMeasurer,
  isArchimateDocument,
  isArchimateNode,
  renderSceneSvg,
} from "@sentropic/diagram-canvas/diagram-render";
import { getProfilePainter } from "@sentropic/diagram-canvas/profile-painters";
import {
  DossierDiagramError,
  readEntityProposed,
  readFocusHintsExtension,
  readFocusPresentationExtension,
  readRelationStrokeStyle,
} from "./diagram-source.js";

/** Pinned column width for Focus `process@1` diagrams (72ch column, scale >= 0.9 under P-R1). */
export const FOCUS_PROCESS_TARGET_WIDTH = 640;

/**
 * Wide default for `process@1` ONLY (dataflow@1 and state@1 keep the 640 pin
 * above): the Focus reading column is 992 px, a flow that does not fit one row
 * wraps onto rows at this width instead of falling back to a vertical stack.
 */
export const FOCUS_PROCESS_WIDE_TARGET_WIDTH = 992;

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

/** Slack over the narrow target before a displayed drawing counts as past the column (the DS `<= ~430` contract). */
const NARROW_DISPLAY_SLACK = 40;

/** Zone frame padding the engine reserves on each side of the cards it holds. */
const ZONE_CARD_INSET = 4;

/** Default container padding (16 px each side), aligned with diagram-canvas. */
const ZONE_CONTAINER_PADDING = 16;
/** Default horizontal gap between sibling cards, aligned with diagram-canvas. */
const DEFAULT_CARD_GAP_X = 24;
/** Fixed horizontal gutter between sibling zones, aligned with diagram-canvas. */
const ZONE_GUTTER = 96;
/** Readability floor (30%) and paint inset (1 px) from diagram-canvas camera contract. */
const MIN_READABLE_SCALE = 0.3;
const FIT_PAINT_INSET = 1;
/** Card widths by anatomy (`v1`: 460, `v2`: 352) from diagramCardModel. */
const CARD_WIDTH_V1 = 460;
const CARD_WIDTH_V2 = 352;

interface DiagramBox {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

interface DiagramGeometryDiagnostic {
  readonly code: "card-outside-viewbox" | "card-text-clipped" | "card-outside-zone" | "zone-outside-zone" | "zone-outside-viewbox" | "label-outside-viewbox";
  readonly path: string;
  readonly message: string;
  readonly entityId?: string;
}

const containsBox = (outer: DiagramBox, inner: DiagramBox, edge?: "left" | "right"): boolean =>
  inner.x >= outer.x + (edge === "left" ? 0 : ZONE_CARD_INSET) - 0.5
  && inner.y >= outer.y - 0.5
  && inner.x + inner.width <= outer.x + outer.width - (edge === "right" ? 0 : ZONE_CARD_INSET) + 0.5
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
 */
export function diagramGeometryDiagnostics(
  drawing: SceneDrawing,
): DiagramGeometryDiagnostic[] {
  const { scene } = drawing;
  const bounds = scene.bounds;
  const view = drawing.result.status === "laid-out" ? drawing.result.view : undefined;
  if (bounds === undefined || view === undefined) return [];
  const diagnostics: DiagramGeometryDiagnostic[] = [];
  // A nested SVG paints at its own size even when placement capped the node.
  const paintedBox = (node: (typeof scene.nodes)[number]) => {
    const box = drawing.components?.get(node.occurrence)?.box;
    return box ? { ...node.rect, width: Math.max(node.rect.width, box.width), height: Math.max(node.rect.height, box.height) } : node.rect;
  };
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
    if (node.kind !== "card" && node.kind !== "zone") continue;
    const zone = node.kind === "card"
      ? homeOf(node.occurrence) ?? zoneByEntity.get(node.entity)
      : (() => {
          const parent = parentOf(node.occurrence);
          return parent === undefined ? undefined : homeOf(parent);
        })();
    if (zone === undefined) continue;
    const rect = paintedBox(node);
    if (containsBox(zone.rect, rect, node.presentation?.groupingEdge)) continue;
    const code = node.kind === "card" ? "card-outside-zone" : "zone-outside-zone";
    diagnostics.push({
      code,
      path: `nodes.${node.occurrence}`,
      entityId: node.entity,
      message: `${node.kind} ${node.occurrence} leaves the frame of ${zone.occurrence} `
        + `(${rect.x}..${rect.x + rect.width} vs ${zone.rect.x}..${zone.rect.x + zone.rect.width})`,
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
  for (const node of scene.nodes) {
    if (node.kind !== "zone" && node.kind !== "card") continue;
    const card = node.kind === "card" || node.collapsed;
    const path = `nodes.${node.occurrence}`;
    for (const { edge, low, high, start } of crossings(paintedBox(node))) {
      diagnostics.push({
        code: card ? "card-outside-viewbox" : "zone-outside-viewbox",
        path, entityId: node.entity,
        message: `${node.kind} ${node.occurrence} crosses the viewBox ${edge} edge (${low}..${high} vs ${start})`,
      });
    }
    const component = drawing.components?.get(node.occurrence);
    if (!component) continue;
    const layout = "collapsed" in component ? component.card : component;
    if (!layout) continue;
    // Check every painted line against the nested SVG and the root canvas.
    // As in the compact origin measurer, approximate widths by scaling
    // linearly from the default role size to the painted size.
    for (const role of ["kicker", "title", "body", "footer"] as const) {
      const lines = role === "footer" ? layout.footerLines : layout[role];
      const clipped = lines.some(line => {
        const width = (measure(line.text, role, Infinity, 1).lineWidths?.[0] ?? 0) * line.size / CARD_GEOMETRY[role].size;
        const x = line.x - (line.anchor === "middle" ? width / 2 : 0);
        const y = line.baseline - baselineOf(0, line.size);
        const height = lineBoxHeight(line.size);
        return x < -0.5 || y < -0.5 || x + width > layout.box.width + 0.5 || y + height > layout.box.height + 0.5 ||
          crossings({ x: node.rect.x + x, y: node.rect.y + y, width, height }).length > 0;
      });
      if (clipped) diagnostics.push({
        code: "card-text-clipped", path, entityId: node.entity,
        message: `card ${node.occurrence} clips its ${role} text`,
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
        // A lowered Mermaid flowchart states a proposed link through its
        // dashed stroke; `generic@1` must declare the attribute to carry it.
        { name: "strokeStyle", kind: "text", maxLength: 20 },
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
        contentDigest: "d3131d6e51f0ed7ce338dbbf73720f4a3b54eac3064cb6bc0e4930aaa79ee540",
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

type SceneDrawing = ReturnType<typeof renderSceneSvg> & {
  readonly components?: ReadonlyMap<SceneOccurrenceRef, CardLayout | ZoneLayout>;
};
type DossierDiagramDrawing = SceneDrawing & {
  diagnostics: (CardDiagnostic | ZoneDiagnostic | SceneDrawing["result"]["warnings"][number])[];
};

export function dossierDiagramLayout(scene: SceneDocument, narrow = false): DossierDiagramLayout {
  const processScene = isFlowScene(scene);
  const presExt = processScene ? undefined : readFocusPresentationExtension(scene);
  const hintsExt = processScene ? undefined : readFocusHintsExtension(scene);
  const useV2Presentation = presExt !== undefined;
  const defaultAnatomy = useV2Presentation ? (presExt.anatomy ?? "v2") : undefined;
  const defaultAlign = useV2Presentation ? presExt.align : undefined;

  // archimate@2: any element that is the `parent` of a groupingContainment relation
  // nests its parts and is drawn as their frame (the organization around its actors).
  const nestingParents = new Set<string>();
  for (const relation of Object.values(scene.relations)) {
    if (relation.profile !== "archimate@2" || relation.type !== "groupingContainment") continue;
    const parent = relation.endpoints.find((endpoint) => endpoint.role === "parent")?.target;
    if (parent !== undefined) nestingParents.add(parent);
  }
  const entities: SceneLayoutInput["presentation"]["entities"] = processScene
    ? {}
    : Object.fromEntries(
        Object.values(scene.entities).map((entity) => {
          const occ = occurrenceRef(`e.${localIdOf(entity.id)}`);
          const override = presExt?.entities?.[occ] ?? presExt?.entities?.[entity.id];
          const form = override?.form ?? (nestingParents.has(entity.id) ? "container" : defaultFormForEntity(entity.type));
          const anatomy = override?.anatomy ?? defaultAnatomy;
          const align = anatomy === "v2" ? (override?.align ?? defaultAlign) : undefined;
          // A lowered Mermaid workflow (flowchart marker) states only node
          // names, while the R7 contract still needs a kicker and a
          // description: derive them from that same name rather than refusing
          // a legal subgraph. Every other scene keeps its authored text (or a
          // bare title): defaulting here would relax the R7 refusal and would
          // rewrite the frozen generic@1 replay (kit 0.5.0).
          const title = override?.text?.title ?? defaultTitleForEntity(entity);
          const isLoweredWorkflow =
            (scene as unknown as { readonly flowchart?: unknown }).flowchart === true;
          const defaultText = !isLoweredWorkflow ? undefined : form === "container"
            ? { kicker: "ZONE", subtitle: title }
            : form === "card" ? { kicker: "ÉTAPE", body: title } : undefined;
          const text_ = override?.text ?? defaultText;
          // archimate@2: the type label is the kicker and the name is the title;
          // an unauthored kicker falls back to the type label (no filler body).
          const archimateKicker = entity.profile === "archimate@2" && text_?.kicker === undefined
            ? { kicker: entity.type.replace(/-/g, " ") } : {};
          const text = text_ === undefined ? { title, ...archimateKicker } : { title, ...archimateKicker, ...text_ };
          return [
            occ,
            {
              form,
              text,
              ...(anatomy === undefined ? {} : { anatomy }),
              // Only phone v1 leaf cards need the component body and origin slots.
              // Desktop, grouping frames and junctions keep ArchiMate notation.
              // Other profiles retain their normal footer growth.
              ...(narrow && anatomy === "v1" && form === "card" && entity.profile === "archimate@2"
                && entity.type !== "grouping" && entity.type !== "junction" ? { fixedComponent: true } : {}),
              ...(align === undefined ? {} : { align }),
              ...(override?.concept === undefined ? {} : { concept: override.concept }),
              ...(override?.bandLayer === undefined ? {} : { bandLayer: override.bandLayer }),
              ...(override?.columnCount === undefined ? {} : { columnCount: override.columnCount }),
              ...(override?.layerLegend === undefined ? {} : { layerLegend: override.layerLegend }),
              ...(override?.foldSide ? { foldSide: override.foldSide } : {}),
              ...(override?.groupingEdge ? { groupingEdge: override.groupingEdge } : {}),
              ...(override?.joinNext ? { joinNext: true } : {}),
              ...(override?.stageShape === undefined ? {} : { stageShape: override.stageShape }),
              ...(override?.icon === undefined ? {} : { icon: override.icon }),
              ...(override?.categoryRef === undefined ? {} : { categoryRef: override.categoryRef as SceneDocument["entities"][string]["id"] }),
              // `status: "proposed"` reaches the renderer as the neutral
              // `proposed` flag: dashed box border plus the « Proposé » legend
              // mark. `existing` (or absent) stays solid.
              ...(readEntityProposed(override?.status) === true ? { proposed: true } : {}),
              // Focus-only activation of the title-priority cascade (owner
              // decision 20/12 « Garder l'avant »): set here, on the Focus
              // dossier path, for every card and container — wide and narrow
              // alike (this builder serves both). No other caller sets the
              // pin; the engine default stays off (frozen geometry), so the
              // r7 governance render and every non-Focus host stay
              // byte-identical to base.
              ...(form === "card" || form === "container" ? { titlePriority: true as const } : {}),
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
  // An authored strokeStyle on a link (a lowered Mermaid proposed edge)
  // must reach the renderer: it opts the scene into DE-2 connectors and keeps
  // the dash it states instead of being dropped as a plain solid arrow.
  const authoredRelationStyles = processScene
    ? {}
    : Object.fromEntries(
        Object.values(scene.relations).flatMap((relation) => {
          const strokeStyle = readRelationStrokeStyle(relation.attributes);
          return strokeStyle === undefined ? [] : [[relation.id, { strokeStyle }] as const];
        }),
      );
  const presentation: SceneLayoutInput["presentation"] = {
    contractPin:
      useV2Presentation || Object.keys(authoredRelationStyles).length > 0
        ? DIAGRAM_PRESENTATION_V2_CONTRACT_PIN
        : PRESENTATION_CONTRACT_PIN,
    entities,
    legends: normalizedLegends,
    categoryTokens: presExt?.categoryTokens ?? [],
    ...(Object.keys(authoredRelationStyles).length === 0 ? {} : { relations: authoredRelationStyles }),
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
    ...(hints === undefined ? {} : { hints: presExt?.keepStageColumns && isArchimateDocument(scene) ? {
      ...hints, keepStageColumns: true,
      ...(presExt.archimateCardAspect ? { archimateCardAspect: presExt.archimateCardAspect } : {}),
    } : hints }),
    phoneKeepsWideCards: true,
    // Focus-only activation of the wrapped process layout: set here, on the
    // Focus dossier path, for process@1 scenes only. No other caller sets it;
    // the engine default stays off (historical geometry).
    ...(isProcessScene(scene) ? { processRowWrap: true as const } : {}),
    legend: presExt?.legend ?? "none" as const,
    ...(presExt?.legendTitle === undefined ? {} : { legendTitle: presExt.legendTitle }),
    ...(presExt?.legendLabels === undefined ? {} : { legendLabels: presExt.legendLabels }),
    ...(presExt?.palette === undefined ? {} : { palette: presExt.palette }),
    ...(presExt?.depthParityStart === undefined ? {} : { depthParityStart: presExt.depthParityStart }),
    ...(processScene
      ? { targetWidth: isProcessScene(scene) ? FOCUS_PROCESS_WIDE_TARGET_WIDTH : FOCUS_PROCESS_TARGET_WIDTH }
      : {}),
    // archimate@2: the live figure lays out from these props, so they carry the 72 grid and the 24/24/72/24 zone padding.
    ...(isArchimateDocument(scene) ? { metrics: { ...ARCHIMATE_SCENE_METRICS } } : {}),
  };
}

export function drawDossierDiagram(
  sectionId: string, title: string, layout: DossierDiagramLayout, collapsed: readonly SceneOccurrenceRef[],
): DossierDiagramDrawing {
  const onRouteLabels = layout.onRouteLabels ?? (
    layout.hints?.composition !== undefined
    && layout.document.profileRefs[0] === "generic@2"
    && architectureLinks(layout.document, layout.view, layout.hints, layout.presentation)
  );
  const input = { ...layout, collapsed, ...(onRouteLabels ? { onRouteLabels: true } : {}) };
  const components = new Map<SceneOccurrenceRef, CardLayout | ZoneLayout>();
  let drawing: SceneDrawing;
  try {
    // renderSceneSvg uses layoutScene and resolveScene for the drawing.
    drawing = renderSceneSvg(input, {
      title,
      phoneLegendsBelowFrame: "all",
      ...(isFlowScene(layout.document) ? {} : {
        measure, onComponentLayout: (node, component) => components.set(node.occurrence, component),
      }),
    });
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
    return { ...withNarrowPansFalse(drawing, layout), diagnostics: warnings };
  }
  const diagnostics = drawing.scene.nodes.flatMap((node) => {
    if (node.kind === "process" || node.kind === "erd") return [];
    // archimate@2 paints its own fixed 16:9 card, wraps each slot inside it and ends a slot that does not fit with an ellipsis: report what it cuts.
    if (isArchimateNode(layout.document, node)) return [...getProfilePainter("archimate").archimateNodeOverflow(layout.document, node, measure)] as unknown as (CardDiagnostic | ZoneDiagnostic)[];
    const component = components.get(node.occurrence);
    if (node.presentation?.fixedComponent && component) {
      const { width, height } = component.box;
      if (width !== CARD_GEOMETRY.width || height !== CARD_GEOMETRY.height) {
        const message = `The v1 card for ${node.entity} measures ${width} × ${height} and must fit ${CARD_GEOMETRY.width} × ${CARD_GEOMETRY.height}. `
          + "Shorten text.footer or text.body and move the full citation to the dossier text.";
        throw new DossierDiagramError(sectionId, "diagram-layout-refused", message, [
          { code: "fixed-card-size", entityId: node.entity, width, height, message },
        ]);
      }
    }
    const overflow = component?.diagnostics ?? [];
    return [...overflow].filter((item) => item.code === "card-overflow" || item.code === "zone-overflow");
  });
  // Paint can seat a missed layout slot on its shaft or on a clear callout.
  const painted = new Set<string>(drawing.scene.labels.filter(label => label.onRoute || (label.repaired && label.leader)).map(label => label.occurrence));
  const warnings = drawing.result.warnings.filter(warning => {
    if (warning.code === "label-unplaced" && warning.refs.length && warning.refs.every(id => painted.has(id))) return false;
    return layoutFailures.has(warning.code) || warning.code.endsWith("-overflow");
  });
  // archimate@2 two-headed relations whose heads had to shrink below the recognisable minimum
  // to fit their route are reported the same way, through this draw result.
  const edgeDiagnostics = drawing.scene.edges.some((edge) => edge.archimate !== undefined)
    ? getProfilePainter("archimate").archimateEdgeDiagnostics(drawing.scene.edges) as unknown as (CardDiagnostic | ZoneDiagnostic)[]
    : [];
  return { ...withNarrowPansFalse(drawing, layout), components, diagnostics: [...diagnostics, ...edgeDiagnostics, ...warnings] };
}

/**
 * P1b: the narrow variant asserts `zoomFit >= 0.30, no pan` by reading the
 * SVG signal. The engine only emits `data-pans="true"` when panning and omits
 * the attribute otherwise; make the readable state explicit in narrow so the
 * phone contract (`data-pans="false"`) is observable. Wide SVGs stay
 * byte-identical (no post-processing outside the narrow variant).
 */
function withNarrowPansFalse(drawing: SceneDrawing, layout: DossierDiagramLayout): SceneDrawing {
  const narrowVariant = (layout.targetWidth ?? 0) > 0 && (layout.targetWidth ?? 0) <= FOCUS_NARROW_TARGET_WIDTH;
  if (!narrowVariant) return drawing;
  if (drawing.result.status !== "laid-out" || drawing.result.fit.pans !== false) return drawing;
  if (drawing.svg.includes("data-pans=")) return drawing;
  return { ...drawing, svg: drawing.svg.replace(' role="img"', ' data-pans="false" role="img"') };
}

/**
 * Derived narrow stacking for zones in the phone variant.
 *
 * - Never conflict with an authored `stacks[zone]` or `grids[zone]`.
 * - When a multi-column staged root grid holds more than two roots, collapse
 *   `grids.root` to a single stage column instead of letting the engine
 *   restack it — but only when two-up materialises (a sibling pair fits at
 *   the full readable width) or containers nest: the engine restack clamps
 *   every zone to `targetWidth - 10` (which pushes nested frames past their
 *   parent's edge and caps leaves to 348 px), while the derived single column
 *   keeps content-sized frames. Zones under authored hints, side-by-side
 *   rails, or numbered cross-zone flows keep the legacy restack frame.
 * - When zones are stacked in ONE derived column, each zone may use the full
 *   narrow readable width: place TWO sibling cards per row with EQUAL widths
 *   whenever two fit at the 0.30 readability threshold; otherwise stack on one
 *   column so cards stay inside their frame (PR 420 guard).
 * - Keep the narrow cap when zones stay side by side or under the legacy
 *   restack or an authored single-column stack: two per row only when two
 *   capped cards fit the narrow frame, else one column.
 */
function narrowZoneStacks(
  scene: SceneDocument,
  layout: DossierDiagramLayout,
  targetWidth: number,
): NonNullable<DossierDiagramLayout["hints"]> {
  const hints = layout.hints!;
  const composition = hints.composition;
  if (composition === undefined) return hints;

  type Composition = NonNullable<typeof composition>;
  type GridDef = Composition["grids"][keyof Composition["grids"]];
  type StackDef = Composition["stacks"][keyof Composition["stacks"]];
  type EntityKey = SceneDocument["entities"][string]["id"];

  const containerEntities = new Set<string>();
  for (const occurrence of layout.containers) {
    const localId = localIdOf(occurrence);
    containerEntities.add(`entity:${localId.startsWith("e.") ? localId.slice(2) : localId}`);
  }

  // Build parent -> children map from profile-declared hierarchy relations.
  const parentOf = new Map<string, string>();
  const rawChildren = new Map<string, string[]>();
  for (const relation of Object.values(scene.relations)) {
    const profile = focusSceneRegistry.get(relation.profile);
    const relType = profile?.relationTypes.find((entry) => entry.id === relation.type);
    const hierarchy = relType?.hierarchy;
    if (hierarchy === undefined) continue;
    const parentEnd = relation.endpoints.find((ep) => ep.role === hierarchy.parentRole)?.target;
    const childEnd = relation.endpoints.find((ep) => ep.role === hierarchy.childRole)?.target;
    if (parentEnd === undefined || childEnd === undefined) continue;
    parentOf.set(childEnd, parentEnd);
    const list = rawChildren.get(parentEnd) ?? [];
    list.push(childEnd);
    rawChildren.set(parentEnd, list);
  }

  const orderedSiblings = (siblings: readonly string[], ordered: readonly string[] | undefined): string[] => {
    const members = new Set(siblings);
    const listed = (ordered ?? []).filter((member) => members.has(member));
    const rest = siblings.filter((member) => !listed.includes(member)).sort();
    return [...listed, ...rest];
  };

  const allEntityIds = Object.keys(scene.entities);
  const rootEntities = orderedSiblings(
    allEntityIds.filter((id) => !parentOf.has(id)),
    hints.rootOrder as readonly string[] | undefined,
  );
  const childrenOf = (entity: string): string[] =>
    orderedSiblings(rawChildren.get(entity) ?? [], hints.ordering?.[entity as EntityKey] as readonly string[] | undefined);

  const narrowZoneMax = targetWidth - 10;
  const narrowLeafMax = narrowZoneMax - 2 * ZONE_CONTAINER_PADDING;
  const readableOuterBudget = (targetWidth - 2 * FIT_PAINT_INSET) / MIN_READABLE_SCALE;
  const cardGapX = hints.cardGapX ?? DEFAULT_CARD_GAP_X;
  const zoneGapX = Math.max(ZONE_GUTTER, hints.zoneGapX ?? ZONE_GUTTER);

  const depthOf = (entity: string): number => {
    let depth = 0;
    let current = parentOf.get(entity);
    const seen = new Set<string>([entity]);
    while (current !== undefined && !seen.has(current)) {
      seen.add(current);
      if (containerEntities.has(current)) depth += 1;
      current = parentOf.get(current);
    }
    return depth;
  };

  const authoredStacks = composition.stacks;

  const leafBaseWidthOf = (entity: string): number => {
    const occ = occurrenceRef(`e.${localIdOf(entity)}`);
    const anatomy = layout.presentation.entities[occ]?.anatomy;
    return anatomy === "v2" ? CARD_WIDTH_V2 : CARD_WIDTH_V1;
  };

  const gapBetween = (left: string, right: string): number =>
    containerEntities.has(left) || containerEntities.has(right) ? zoneGapX : cardGapX;

  const zoneIsAuthored = (entity: string): boolean =>
    authoredStacks[entity as EntityKey] !== undefined || preCollapseGrids[entity] !== undefined;

  // P1 probe at the full readable budget (no caps): the content width a zone
  // would need if it paired adjacent siblings wherever two fit.
  const probeWidthOf = (entity: string): number => {
    if (!containerEntities.has(entity)) return leafBaseWidthOf(entity);
    const kids = childrenOf(entity);
    if (kids.length === 0) return leafBaseWidthOf(entity);
    const widths = kids.map(probeWidthOf);
    const maxInner = readableOuterBudget - 2 * ZONE_CONTAINER_PADDING * (depthOf(entity) + 1);
    let content = 0;
    for (let i = 0; i < kids.length; i += 1) {
      const left = kids[i]!;
      const right = kids[i + 1];
      if (right !== undefined && widths[i]! + gapBetween(left, right) + widths[i + 1]! <= maxInner + 0.5) {
        content = Math.max(content, widths[i]! + gapBetween(left, right) + widths[i + 1]!);
        i += 1;
      } else {
        content = Math.max(content, widths[i]!);
      }
    }
    return content + 2 * ZONE_CONTAINER_PADDING;
  };

  const pairFitsAtFullBudget = (entity: string): boolean => {
    if (zoneIsAuthored(entity)) return false;
    const kids = childrenOf(entity);
    if (kids.length < 2) return false;
    const maxInner = readableOuterBudget - 2 * ZONE_CONTAINER_PADDING * (depthOf(entity) + 1);
    const widths = kids.map(probeWidthOf);
    return kids.some((child, i) => {
      const next = kids[i + 1];
      if (next === undefined) return false;
      return widths[i]! + gapBetween(child, next) + widths[i + 1]! <= maxInner + 0.5;
    });
  };

  const preCollapseGrids: Record<string, GridDef> = { ...composition.grids };
  const rootGrid = preCollapseGrids["root"];
  const rootIsMultiColumn = rootGrid !== undefined
    && Array.isArray(rootGrid.stage_columns)
    && rootGrid.stage_columns.length > 1;
  const hasNestedContainers = [...containerEntities].some((id) => {
    const parent = parentOf.get(id);
    return parent !== undefined && containerEntities.has(parent);
  });
  // Conservative signals from the authored composition: a peripheral rail, a
  // multi-column child grid or a row stack lays zones out side by side, so
  // collapsing for two-up would widen the drawing past zoom 0.30 (P1b).
  const gateConservative =
    (rootGrid?.peripheral_columns?.length ?? 0) > 0 ||
    Object.entries(preCollapseGrids).some(([scope, grid]) =>
      scope !== "root" && grid !== undefined
      && Array.isArray((grid as { readonly stage_columns?: unknown }).stage_columns)
      && ((grid as { readonly stage_columns: readonly string[] }).stage_columns.length > 1)) ||
    Object.values(composition.stacks ?? {}).some(
      (stack) => (stack as { readonly axis?: string } | undefined)?.axis === "row",
    );
  // A numbered cross-zone flow (a non-hierarchy relation spanning distinct
  // top-level roots) keeps the single phone column: two-up zones push link
  // detours and edge labels past the readable budget (zoom < 0.30 with pan),
  // while link-free zones pair up safely.
  const topRootOf = (entity: string): string => {
    let current = entity;
    const seen = new Set<string>([current]);
    let parent = parentOf.get(current);
    while (parent !== undefined && !seen.has(parent)) {
      seen.add(current);
      current = parent;
      parent = parentOf.get(current);
    }
    return current;
  };
  const hasCrossZoneFlows = Object.values(scene.relations).some((relation) => {
    const profile = focusSceneRegistry.get(relation.profile);
    const relType = profile?.relationTypes.find((entry) => entry.id === relation.type);
    if (relType?.hierarchy !== undefined) return false;
    const roots = new Set<string>();
    for (const endpoint of relation.endpoints) {
      const target = endpoint.target;
      if (typeof target !== "string" || !Object.hasOwn(scene.entities, target)) continue;
      roots.add(topRootOf(target));
      if (roots.size > 1) return true;
    }
    return false;
  });
  // P1 (owner): collapse the root to a single derived column instead of
  // letting the engine restack it — but only when two-up materialises. The
  // engine restack clamps every zone to `targetWidth - 10`, which forbids two
  // cards per row even when two fit at the readability threshold; the derived
  // single column stacks the zones identically while keeping content-sized
  // zone frames. Nested containers keep the historical collapse; scenes whose
  // zones stay authored (grants, authored five-zones), side by side, or
  // crossed by numbered flows keep the legacy restack frame.
  // P1c: never place one root in both a transverse band and a peripheral
  // column; child `inherit` grids are rewritten to the surviving column.
  const wouldPair = [...containerEntities].some(pairFitsAtFullBudget);
  let nextGrids: Record<string, GridDef> = { ...composition.grids };
  if (rootIsMultiColumn && rootEntities.length > 2
    && (hasNestedContainers || (!gateConservative && !hasCrossZoneFlows && wouldPair))) {
    const singleCol = rootGrid.stage_columns[0]!;
    const peripheralItems = new Set<string>(
      (rootGrid.peripheral_columns ?? []).flatMap((col) => col.items as readonly string[]),
    );
    const bandEntities = rootEntities.filter((entity) => !peripheralItems.has(entity));
    const bands = bandEntities.map((entity, index) => ({
      id: `n${index}`,
      items: [entity as EntityKey],
    }));
    const cells = Object.fromEntries(bandEntities.map((entity) => [entity, { column: singleCol }]));
    // Keep peripheral columns untouched (including from_band): dropping the
    // band while keeping the side breaks start rails the same way.
    const peripherals = rootGrid.peripheral_columns;
    nextGrids["root"] = {
      stage_columns: [singleCol],
      transverse_bands: bands,
      ...(peripherals === undefined ? {} : { peripheral_columns: peripherals }),
      ...(rootGrid.cells === undefined ? {} : { cells }),
    } as GridDef;
    for (const [scope, grid] of Object.entries(nextGrids)) {
      if (scope === "root" || grid === undefined) continue;
      if ((grid as { readonly stage_columns?: unknown }).stage_columns !== "inherit") continue;
      const inheritGrid = grid as unknown as {
        readonly transverse_bands: readonly { readonly id: string; readonly items: readonly EntityKey[] }[];
        readonly cells?: Readonly<Record<string, { readonly column: string }>>;
      };
      const rewrittenCells = Object.fromEntries(
        Object.keys(inheritGrid.cells ?? {}).map((key) => [key, { column: singleCol }]),
      );
      nextGrids[scope] = {
        ...(grid as unknown as Record<string, unknown>),
        stage_columns: [singleCol],
        ...(Object.keys(rewrittenCells).length === 0 ? {} : { cells: rewrittenCells }),
      } as unknown as GridDef;
    }
  }

  // When the collapse did not fire but the root is still multi-column with
  // more than two roots, the engine restacks it with its phone frame (every
  // zone clamped to `targetWidth - 10`, leaves to the narrow leaf max).
  // Zones stacked by the engine keep that legacy cap.
  const activeRoot = nextGrids["root"];
  const engineRestackActive =
    activeRoot !== undefined &&
    Array.isArray(activeRoot.stage_columns) &&
    activeRoot.stage_columns.length > 1 &&
    rootEntities.length > 2;

  // P1c: the engine restacks a multi-column root with more than two roots
  // when we did not collapse it. An `inherit` child grid would then resolve
  // against columns that no longer exist, so rewrite it to the surviving
  // first column before the engine sees it.
  if (engineRestackActive && activeRoot !== undefined && Array.isArray(activeRoot.stage_columns)) {
    const survivingCol = (activeRoot.stage_columns as readonly string[])[0]!;
    for (const [scope, grid] of Object.entries(nextGrids)) {
      if (scope === "root" || grid === undefined) continue;
      if ((grid as { readonly stage_columns?: unknown }).stage_columns !== "inherit") continue;
      const inheritGrid = grid as unknown as {
        readonly cells?: Readonly<Record<string, { readonly column: string }>>;
      };
      const rewrittenCells = Object.fromEntries(
        Object.keys(inheritGrid.cells ?? {}).map((key) => [key, { column: survivingCol }]),
      );
      nextGrids[scope] = {
        ...(grid as unknown as Record<string, unknown>),
        stage_columns: [survivingCol],
        ...(Object.keys(rewrittenCells).length === 0 ? {} : { cells: rewrittenCells }),
      } as unknown as (typeof nextGrids)[string];
    }
  }

  // P1b: when the root keeps several stage columns, a peripheral rail, a
  // multi-column child grid or a row stack, the zones are laid out side by
  // side. Giving each the whole readable budget (1293 px) puts two columns of
  // cards in every zone (1616 px, zoom 0.24, pan) instead of one column per
  // zone (864 px, zoom 0.45). Be conservative: two per row only when two fit
  // in the narrow frame, else one column.
  const rootIsMulti = activeRoot !== undefined
    && Array.isArray(activeRoot.stage_columns)
    && activeRoot.stage_columns.length > 1;
  const hasPeripheral = (activeRoot?.peripheral_columns?.length ?? 0) > 0;
  const hasMultiColChildGrid = Object.entries(nextGrids).some(([scope, grid]) =>
    scope !== "root" && grid !== undefined
    && Array.isArray((grid as { readonly stage_columns?: unknown }).stage_columns)
    && ((grid as { readonly stage_columns: readonly string[] }).stage_columns.length > 1));
  const hasRowStack = Object.values(composition.stacks ?? {}).some(
    (stack) => (stack as { readonly axis?: string } | undefined)?.axis === "row",
  );
  const conservativeNarrow = rootIsMulti || hasPeripheral || hasMultiColChildGrid || hasRowStack;

  // P1 (owner): a zone collapsed into the derived single column owns the full
  // narrow readable width, so sibling cards keep their anatomy width and pair
  // up whenever two fit at the threshold (equal widths when the zone is
  // uniform). P1b + P1f + F4: the legacy engine restack, zones laid out side
  // by side, and zones under an authored single-column stack stay capped to
  // the narrow leaf max, so two-up never widens the drawing past zoom 0.30
  // and authored columns keep their phone frame.
  const zoneCapped = (entity: string): boolean =>
    engineRestackActive || conservativeNarrow ||
    (authoredStacks[entity as EntityKey] as { readonly axis?: string } | undefined)?.axis === "column";

  const derivedStacks: Record<string, StackDef> = {};
  const derivedGrids: Record<string, GridDef> = {};
  const computedWidth = new Map<string, number>();

  const maxInnerWidthFor = (entity: string): number => {
    // P1b: a side-by-side root must not lend its whole readable budget to
    // every zone. Two per row only when two capped cards fit the narrow
    // frame; otherwise one column so the drawing keeps zoom >= 0.30, no pan.
    if (engineRestackActive || conservativeNarrow) return narrowLeafMax;
    // P1 (owner): a zone restacked in one column owns the full readable width.
    return readableOuterBudget - 2 * ZONE_CONTAINER_PADDING * (depthOf(entity) + 1);
  };

  const computeContainer = (entity: string): number => {
    const cached = computedWidth.get(entity);
    if (cached !== undefined) return cached;
    if (engineRestackActive) {
      // Legacy engine restack: the engine clamps every zone to narrowZoneMax
      // and leaves to the narrow leaf max, so size children before stacking
      // and keep a single column unless a capped pair fits the narrow frame.
      for (const child of childrenOf(entity)) {
        if (containerEntities.has(child)) computeContainer(child);
      }
      if (authoredStacks[entity as EntityKey] === undefined && nextGrids[entity] === undefined) {
        const children = childrenOf(entity);
        if (children.length >= 2) {
          const maxInner = maxInnerWidthFor(entity);
          const pairFits = children.some((child, i) => {
            const next = children[i + 1];
            if (next === undefined) return false;
            const lw = containerEntities.has(child) ? computeContainer(child) : leafBaseWidthOf(child);
            const rw = containerEntities.has(next) ? computeContainer(next) : leafBaseWidthOf(next);
            return lw + gapBetween(child, next) + rw <= maxInner + 0.5;
          });
          if (!pairFits) {
            derivedStacks[entity] = { axis: "column" };
          }
        }
      }
      computedWidth.set(entity, narrowZoneMax);
      return narrowZoneMax;
    }
    const capped = zoneCapped(entity);
    const childWidth = (child: string): number => {
      if (containerEntities.has(child)) return computeContainer(child);
      const base = leafBaseWidthOf(child);
      return capped ? Math.min(base, narrowLeafMax) : base;
    };
    const children = childrenOf(entity);
    if (children.length === 0) {
      const base = leafBaseWidthOf(entity);
      const w = capped ? Math.min(base, narrowLeafMax) : base;
      computedWidth.set(entity, w);
      return w;
    }
    const childWidths = children.map(childWidth);

    const authoredStack = authoredStacks[entity as EntityKey];
    const authoredGrid = nextGrids[entity];
    if (authoredStack !== undefined || authoredGrid !== undefined || children.length < 2) {
      const contentW =
        authoredStack?.axis === "row"
          ? childWidths.reduce((sum, w, i) => sum + w + (i > 0 ? gapBetween(children[i - 1]!, children[i]!) : 0), 0)
          : Math.max(...childWidths);
      const outer = contentW + 2 * ZONE_CONTAINER_PADDING;
      computedWidth.set(entity, outer);
      return outer;
    }

    // Group adjacent siblings into pairs when two fit inside the zone frame at
    // the readability threshold; otherwise keep a single column.
    const maxInner = maxInnerWidthFor(entity);
    const rows: string[][] = [];
    for (let i = 0; i < children.length; i += 1) {
      const left = children[i]!;
      const right = children[i + 1];
      if (right !== undefined && childWidths[i]! + gapBetween(left, right) + childWidths[i + 1]! <= maxInner + 0.5) {
        rows.push([left, right]);
        i += 1;
      } else {
        rows.push([left]);
      }
    }

    const anyTwoUp = rows.some((row) => row.length === 2);
    if (!anyTwoUp) {
      derivedStacks[entity] = { axis: "column" };
      const outer = Math.max(...childWidths) + 2 * ZONE_CONTAINER_PADDING;
      computedWidth.set(entity, outer);
      return outer;
    }

    derivedGrids[entity] = {
      stage_columns: ["c0", "c1"],
      transverse_bands: rows.map((row, idx) => ({ id: `n${idx}`, items: row as EntityKey[] })),
      cells: Object.fromEntries(
        rows.flatMap((row) => row.map((item, colIdx) => [item, { column: colIdx === 0 ? "c0" : "c1" }])),
      ),
    } as GridDef;

    const maxRowW = Math.max(
      ...rows.map((row) => {
        if (row.length === 1) return childWidth(row[0]!);
        return childWidth(row[0]!) + gapBetween(row[0]!, row[1]!) + childWidth(row[1]!);
      }),
    );
    const outer = maxRowW + 2 * ZONE_CONTAINER_PADDING;
    computedWidth.set(entity, outer);
    return outer;
  };

  for (const entity of containerEntities) {
    computeContainer(entity);
  }

  // The phone restack orders unlisted roots by UTF-16 order, which swaps zones
  // the author declared first (a workspace drawn above the instance that
  // holds it). Absent an authored root order, the declaration order wins.
  const declaredRootOrder = hints.rootOrder === undefined && rootEntities.length > 2
    ? allEntityIds.filter((id) => !parentOf.has(id)) as unknown as NonNullable<typeof hints.rootOrder>
    : undefined;
  return {
    ...hints,
    ...(declaredRootOrder === undefined ? {} : { rootOrder: declaredRootOrder }),
    composition: {
      ...composition,
      grids: { ...nextGrids, ...derivedGrids } as Composition["grids"],
      stacks: { ...authoredStacks, ...derivedStacks } as Composition["stacks"],
    },
  };
}

type DossierDiagramDiagnostic = DossierDiagramDrawing["diagnostics"][number];

/**
 * Informational per-box fallback from compact `v2` (`352 × 154`) to frozen
 * `v1` (`460 × 200`): emitted only when the fallback box keeps every slot
 * untruncated (if `v1` still truncates, `layoutCard` emits `reason: "truncated"`
 * instead). `renderCardSvg` and `renderZoneSvg` already exclude `fallback-v1`
 * from `data-card-overflow` / `data-zone-overflow` (W1-19).
 */
function isAnatomyFallbackDiagnostic(diagnostic: DossierDiagramDiagnostic): boolean {
  const code = (diagnostic as { readonly code?: string }).code;
  if (code !== "card-overflow" && code !== "zone-overflow") return false;
  if ("reason" in diagnostic && diagnostic.reason === "fallback-v1") return true;
  if ("details" in diagnostic && diagnostic.details?.["reason"] === "fallback-v1") return true;
  return false;
}

/**
 * Title priority (owner rule, opt-in — owner decision 20/12 « Garder
 * l'avant »): `dossierDiagramLayout` stamps `titlePriority: true` on every
 * Focus dossier card and container (wide and narrow), so when a title needs
 * a second line the body (then the kicker) yields its line and is ellipsized
 * with the full text kept in title/aria. That yielded-slot ellipsis is
 * reported with `reason: "title-priority"` and never refuses the build; only
 * the title itself refusing (`reason: "truncated"` on slot `title`) still
 * blocks. `renderCardSvg` excludes `title-priority` from `data-card-overflow`
 * like `fallback-v1` (W1-19). No other caller sets the pin, so the reason
 * never appears outside the Focus dossier path.
 */
function isTitlePriorityDiagnostic(diagnostic: DossierDiagramDiagnostic): boolean {
  const code = (diagnostic as { readonly code?: string }).code;
  if (code !== "card-overflow" && code !== "zone-overflow") return false;
  if ("reason" in diagnostic && diagnostic.reason === "title-priority") return true;
  if ("details" in diagnostic && diagnostic.details?.["reason"] === "title-priority") return true;
  return false;
}

export function prepareDossierDiagram(
  sectionId: string,
  title: string,
  scene: SceneDocument,
  options?: { readonly targetWidth?: number },
): { layout: DossierDiagramLayout; expanded: DossierDiagramDrawing; folded: DossierDiagramDrawing } {
  // A 412 px host still uses the same phone column as the static variant.
  // Use the planner's breakpoint for validation and its phone width for restacking.
  const narrow = options?.targetWidth !== undefined && isNarrowLayoutWidth(options.targetWidth);
  const baseLayout = dossierDiagramLayout(scene, narrow);
  const requested = options?.targetWidth ?? FOCUS_NARROW_TARGET_WIDTH;
  const columnWidth = narrow ? Math.min(requested, FOCUS_NARROW_TARGET_WIDTH) : requested;
  // The phone template gives a composed diagram a 380 px reading column.
  const targetWidth = narrow && baseLayout.hints?.composition &&
    architectureLinks(scene, baseLayout.view, baseLayout.hints, baseLayout.presentation)
    ? Math.min(columnWidth, 380) : columnWidth;
  const targetLayout = options?.targetWidth === undefined ? baseLayout : { ...baseLayout, targetWidth };
  const layout: DossierDiagramLayout = narrow && targetLayout.hints !== undefined && !targetLayout.hints.keepStageColumns
    ? { ...targetLayout, hints: narrowZoneStacks(scene, targetLayout, targetWidth) }
    : targetLayout;
  const expanded = drawDossierDiagram(sectionId, title, layout, []);
  if (expanded.scene.r7Connectors) {
    const incomplete: string[] = [];
    // generic@1 cannot encode a presentation extension (checkScene). Its
    // title-only input still gets R7 links, including the pinned ecosystem.
    const titleOnly = scene.profileRefs.length === 1 && scene.profileRefs[0] === "generic@1";
    const archimateOccurrences = new Set(Object.values(layout.document.entities)
      .filter((entity) => entity.profile === "archimate@2").map((entity) => occurrenceRef(`e.${localIdOf(entity.id)}`)));
    for (const [occurrence, { form, text }] of Object.entries(layout.presentation.entities)) {
      if (form !== "card" && form !== "container") continue;
      const missing = missingR7EntityFields(
        form,
        text,
        titleOnly,
        archimateOccurrences.has(occurrence as SceneOccurrenceRef),
      );
      if (missing.length > 0) {
        incomplete.push(`R7 ${form} ${occurrence} requires non-empty ${missing.join(" and ")} text`);
      }
    }
    if (incomplete.length) throw new DossierDiagramError(sectionId, "diagram-layout-refused", incomplete.join("\n"));
  }
  const folded = layout.containers.length === 0 ? expanded : drawDossierDiagram(sectionId, title, layout, layout.containers);
  const diagnostics = folded === expanded ? expanded.diagnostics : [...expanded.diagnostics, ...folded.diagnostics];
  const blocking = narrow
    ? diagnostics.filter((d) => {
        const code = (d as { code?: string }).code ?? "";
        // A process label that finds no place is a transition drawn without its
        // label: the reader cannot tell which branch carries which condition.
        // Process layout now places every label or reports it, so it blocks.
        if (code === "label-unplaced" && !isProcessScene(scene)) return false;
        // Only fixed components require every text slot to fit. Notation
        // cards can ellipsize a slot while keeping its full accessible text.
        if (code === "card-overflow" || code === "zone-overflow") {
          return "reason" in d && d.reason === "truncated" && "entityId" in d
            && expanded.scene.nodes.some(node => node.entity === d.entityId && node.presentation?.fixedComponent);
        }
        return layoutFailures.has(code);
      })
    : diagnostics.filter((d) => !isAnatomyFallbackDiagnostic(d) && !isTitlePriorityDiagnostic(d));
  if (blocking.length !== 0) {
    throw new DossierDiagramError(sectionId, "diagram-layout-refused",
      `The DS engine reported ${blocking.map(({ code }) => code).join(", ")}`, blocking);
  }
  // The narrow variant must fit the viewport it declares (owner report 03/12):
  // cards stay inside their zone frame and the drawing inside the phone budget.
  // A drawing that cannot satisfy that is refused, never shipped as the phone
  // view and shrunk to a fraction of its designed size.
  if (narrow) {
    const geometry = [
      ...diagramGeometryDiagnostics(expanded),
      ...(folded === expanded ? [] : diagramGeometryDiagnostics(folded)),
    ];
    if (geometry.length !== 0) {
      throw new DossierDiagramError(sectionId, "diagram-layout-refused",
        `The DS narrow layout does not fit its viewport: ${[...new Set(geometry.map(({ code }) => code))].join(", ")}`,
        geometry);
    }
    // The drawing as displayed (viewBox scaled by the SVG width attribute) must
    // fit the phone column: a card frame that grows past it is clipped by the page.
    // Flows and sequences size themselves (their own zoom and pan contract).
    // archimate@2 keeps the 72 grid for both notation and fixed v1 cards
    // at a scale bounded by ARCHIMATE_MIN_READABLE_SCALE/ARCHIMATE_MAX_DISPLAY_SCALE,
    // so the phone column can pan without shrinking the labels below the floor.
    const selfSizing = isFlowScene(scene) || isSequenceScene(scene) || isArchimateDocument(scene);
    const architecture = architectureLinks(scene, layout.view, layout.hints, layout.presentation);
    const wide = selfSizing ? [] : [expanded, ...(folded === expanded ? [] : [folded])].flatMap((drawing) => {
      // Like ArchiMate, architecture scrolls within the figure. Only
      // accept the extra width when the renderer actually declared panning
      // at or above the phone reading scale.
      if (architecture && drawing.svg.includes('data-pans="true"') &&
          Number(drawing.svg.match(/data-display-scale="([\d.]+)"/)?.[1]) >= 0.45) return [];
      const shown = Number(drawing.svg.match(/<svg[^>]* width="([\d.]+)"/)?.[1] ?? Number.NaN);
      return Number.isFinite(shown) && shown > targetWidth + NARROW_DISPLAY_SLACK ? [shown] : [];
    });
    if (wide.length !== 0) {
      throw new DossierDiagramError(sectionId, "diagram-layout-refused",
        `The DS narrow layout does not fit its viewport: drawing displayed ${Math.round(Math.max(...wide))} px wide in a ${targetWidth} px column`);
    }
  }
  return { layout, expanded, folded };
}
