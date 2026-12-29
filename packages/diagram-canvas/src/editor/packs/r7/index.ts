/**
 * R7 (`generic@2`) notation pack for the embedded diagram editor
 * (Stage 1, lots R01–R03: binding, palette, validation, scene projection,
 * role/direction-checked relation legality, and reversible retypes).
 *
 * Pure and declarative behind the frozen Stage 0 `EditorPack` interface.
 * Card creates a `node`, Zone creates a `container`; category keys follow
 * the `generic@2` key grammar and stay domain data, separate from styles.
 * It never writes storage, installs handlers or paints a private preview.
 */

import {
  DIAGRAM_PRESENTATION_V2_CONTRACT_PIN,
  GENERIC2_PROFILE_ID,
  GENERIC_KEY_PATTERN,
  allProfilesRegistry,
  shippedExecutorBindings,
  validateDocument,
  type AttributeValue,
} from "@sentropic/diagram-core";
import { cardLineMeasurer, defaultCardMeasure, sceneCardMeasure } from "../../../presentation/diagramCardModel.js";
import { layoutScene, resolveScene } from "../../../presentation/diagramSceneModel.js";
import type { SceneModel } from "../../../presentation/diagramSceneModel.js";
import {
  EDITOR_SCENE_SCHEMA,
  type EditorFieldSchema,
  type EditorMeasureResult,
  type EditorPack,
  type EditorPackContext,
  type EditorPaletteItem,
  type EditorReason,
  type EditorSceneProjection,
  type EditorSceneSubpart,
} from "../../core/contracts.js";
import { r7LegalEnds, r7RelationKinds } from "./relations.js";
import { r7Retypes } from "./retypes.js";
import { editorBindings } from "../../core/project.js";

export const R7_PACK_VERSION = "r7-pack/1" as const;

const CATEGORY_KEY_RE = new RegExp(GENERIC_KEY_PATTERN);

const PALETTE: readonly EditorPaletteItem[] = [
  {
    id: "node",
    label: "Card",
    group: "elements",
    keywords: ["card", "node", "element"],
    defaultSize: { width: 160, height: 72 },
  },
  {
    id: "container",
    label: "Zone",
    group: "elements",
    keywords: ["zone", "container", "frame", "group"],
    isContainer: true,
    defaultSize: { width: 320, height: 220 },
  },
];

const CATEGORY_FIELD: EditorFieldSchema = {
  name: "category",
  label: "Category",
  kind: "text",
  maxLength: 40,
  pattern: GENERIC_KEY_PATTERN,
};

function entityFields(type: string): readonly EditorFieldSchema[] {
  if (type === "node") {
    return [
      { name: "name", label: "Name", kind: "text", required: true, maxLength: 200 },
      { name: "state", label: "State", kind: "enum", options: ["draft", "active", "retired"] },
      CATEGORY_FIELD,
    ];
  }
  if (type === "container") {
    return [
      { name: "name", label: "Name", kind: "text", required: true, maxLength: 200 },
      { name: "kicker", label: "Kicker", kind: "text", maxLength: 60 },
      { name: "description", label: "Description", kind: "text", maxLength: 300 },
      CATEGORY_FIELD,
    ];
  }
  return [];
}

const RELATION_FIELDS: Readonly<Record<string, readonly EditorFieldSchema[]>> = {
  link: [
    { name: "label", label: "Label", kind: "text", maxLength: 200 },
    { name: "weight", label: "Weight", kind: "quantity", units: ["unit"] },
  ],
  association: [{ name: "label", label: "Label", kind: "text", maxLength: 120 }],
};

function textOf(attributes: Readonly<Record<string, AttributeValue>>, name: string): string | undefined {
  const value = attributes[name];
  return value !== undefined && value.kind === "text" ? value.value : undefined;
}

const measureLines = cardLineMeasurer(sceneCardMeasure(defaultCardMeasure));

const CARD_DEFAULT = { width: 160, height: 72 } as const;
const ZONE_DEFAULT = { width: 320, height: 220, minWidth: 160, minHeight: 120 } as const;

function measureEntity(entityType: string, attributes: Readonly<Record<string, AttributeValue>>): EditorMeasureResult {
  if (entityType === "container" || entityType === "legend") return { ...ZONE_DEFAULT };
  const title = textOf(attributes, "name") ?? "";
  const measured = measureLines({
    text: title,
    role: "title",
    availableWidth: Number.MAX_SAFE_INTEGER,
    allocatedLines: 1,
    folded: false,
  });
  const width = Math.max(CARD_DEFAULT.width, Math.ceil(measured.width) + 32);
  const height = Math.max(CARD_DEFAULT.height, Math.ceil(measured.height) + 32);
  return { width, height, minWidth: 96, minHeight: 48 };
}

function validateContext(context: EditorPackContext): readonly EditorReason[] {
  const reasons: EditorReason[] = [];
  for (const entity of Object.values(context.document.entities)) {
    if (entity.profile !== GENERIC2_PROFILE_ID) continue;
    if (entity.type !== "node" && entity.type !== "container" && entity.type !== "legend" && entity.type !== "legend-key") {
      reasons.push({
        code: "unknown-entity-type",
        message: `Entity ${entity.id} has unknown generic@2 type "${entity.type}"`,
        refs: [entity.id],
      });
      continue;
    }
    const name = textOf(entity.attributes, "name");
    if (name === undefined || name === "") {
      reasons.push({
        code: "name-required",
        message: `Entity ${entity.id} (${entity.type}) requires a non-empty name`,
        refs: [entity.id],
      });
    } else if (name.length > 200) {
      reasons.push({
        code: "name-too-long",
        message: `Entity ${entity.id} name is ${name.length} characters; the limit is 200`,
        refs: [entity.id],
      });
    }
    const category = textOf(entity.attributes, "category");
    if (category !== undefined && (category.length > 40 || !CATEGORY_KEY_RE.test(category))) {
      reasons.push({
        code: "invalid-category-key",
        message: `Entity ${entity.id} category "${category}" does not match ${GENERIC_KEY_PATTERN} (max 40 chars)`,
        refs: [entity.id],
      });
    }
  }
  // Link labels are capped at 200 characters.
  for (const relation of Object.values(context.document.relations)) {
    if (relation.profile !== GENERIC2_PROFILE_ID) continue;
    const label = textOf(relation.attributes, "label");
    const limit = relation.type === "association" ? 120 : 200;
    if (label !== undefined && label.length > limit) {
      reasons.push({
        code: "label-too-long",
        message: `Relation ${relation.id} label is ${label.length} characters; the limit is ${limit}`,
        refs: [relation.id],
      });
    }
  }
  // Full Core validation on top of the pack-level checks.
  for (const diagnostic of validateDocument(context.document, {
    registry: allProfilesRegistry,
    bindings: editorBindings(GENERIC2_PROFILE_ID),
  })) {
    reasons.push({
      code: diagnostic.code,
      message: diagnostic.message,
      ...(diagnostic.refs === undefined ? {} : { refs: diagnostic.refs }),
    });
  }
  return reasons;
}

/** Empty scene model when the view has no drawable content. */
function emptySceneModel(): SceneModel {
  return {
    badges: [],
    flows: { scenarios: [], byRelation: {}, byEntity: {} },
    flowTargets: {},
    nodeTargets: [],
    flowRepresentatives: {},
    flowEnds: {},
    flowAncestors: {},
    flowSummaryLabels: {},
    contentSize: { width: 0, height: 0 },
    nodes: [],
    edges: [],
    labels: [],
    r7Connectors: false,
    connectorCutouts: [],
    orientations: {},
  };
}

function projectScene(input: {
  readonly context: EditorPackContext;
  readonly viewId: string;
  readonly collapsed?: readonly string[];
}): EditorSceneProjection {
  const { context, viewId } = input;
  const view = context.views[viewId];
  if (view === undefined) {
    return { schema: EDITOR_SCENE_SCHEMA, viewId: viewId as never, scene: emptySceneModel(), subparts: [] };
  }
  const collapsed = input.collapsed ?? context.collapsed;
  const placement = context.placements[viewId];
  const presentation = {
    contractPin: DIAGRAM_PRESENTATION_V2_CONTRACT_PIN,
    entities: Object.fromEntries(
      Object.values(view.entityOccurrences).map((occurrence) => {
        const entity = context.document.entities[occurrence.entity];
        const title = entity === undefined ? "" : (textOf(entity.attributes, "name") ?? "");
        const isZone = entity?.type === "container" || entity?.type === "legend";
        return [
          occurrence.id,
          {
            form: isZone ? ("zone" as const) : ("card" as const),
            text: { title },
          },
        ];
      }),
    ),
    legends: {},
    categoryTokens: [],
  };
  const result = layoutScene({
    document: context.document,
    view,
    presentation: presentation as never,
    registry: allProfilesRegistry,
    bindings: shippedExecutorBindings,
    measureLines,
    collapsed: collapsed as never,
    legend: "none",
    ...(placement !== undefined ? { authoredGeometry: placement } : {}),
  });
  if (result.status !== "laid-out") {
    return { schema: EDITOR_SCENE_SCHEMA, viewId: viewId as never, scene: emptySceneModel(), subparts: [] };
  }
  const scene = resolveScene(result, {
    document: context.document,
    view,
    presentation: presentation as never,
    measureLines,
    legend: "none",
  });
  const subparts: EditorSceneSubpart[] = [];
  for (const node of scene.nodes) {
    subparts.push({
      id: `${node.occurrence}:body`,
      occurrence: node.occurrence as never,
      kind: "body",
      bounds: node.rect,
      accessibleName: node.text,
    });
    if (node.text !== "") {
      subparts.push({
        id: `${node.occurrence}:label`,
        occurrence: node.occurrence as never,
        kind: "label",
        bounds: node.rect,
        accessibleName: node.text,
      });
    }
  }
  for (const edge of scene.edges) {
    subparts.push({
      id: `${edge.occurrence}:shaft`,
      occurrence: edge.occurrence as never,
      kind: "shaft",
      bounds: {
        x: Math.min(...edge.points.map((point) => point.x)),
        y: Math.min(...edge.points.map((point) => point.y)),
        width:
          Math.max(...edge.points.map((point) => point.x)) - Math.min(...edge.points.map((point) => point.x)),
        height:
          Math.max(...edge.points.map((point) => point.y)) - Math.min(...edge.points.map((point) => point.y)),
      },
    });
  }
  return { schema: EDITOR_SCENE_SCHEMA, viewId: viewId as never, scene, subparts };
}

export const r7Pack: EditorPack<typeof GENERIC2_PROFILE_ID> = {
  profile: GENERIC2_PROFILE_ID,
  version: R7_PACK_VERSION,
  palette: PALETTE,
  fields({ kind, type }) {
    return kind === "entity" ? entityFields(type) : (RELATION_FIELDS[type] ?? []);
  },
  measure({ entityType, attributes }) {
    return measureEntity(entityType, attributes);
  },
  legalEnds(input) {
    return r7LegalEnds(input);
  },
  relationKinds(input) {
    return r7RelationKinds(input);
  },
  retypes(input) {
    return r7Retypes(input);
  },
  validate(context) {
    return validateContext(context);
  },
  projectScene(input) {
    return projectScene(input);
  },
};
