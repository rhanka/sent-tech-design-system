/**
 * ArchiMate (`archimate@2`) notation pack for the embedded diagram editor
 * (Stage 1, lots A01–A03: palette, fields, measure, validate, scene
 * projection, ordered-matrix relation legality, and retype candidates).
 *
 * Pure and declarative behind the frozen Stage 0 `EditorPack` interface: it
 * supplies the pinned 61-row catalogue, typed fields, measurements and
 * validation reasons. It never writes storage, installs handlers or paints
 * a private preview. Relation legality (A02) and retypes (A03) follow.
 */

import {
  ARCHIMATE2_PROFILE_ID,
  ARCHIMATE_CATALOGUE,
  DIAGRAM_PRESENTATION_V2_CONTRACT_PIN,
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
import { archimateLegalEnds, archimateRelationKinds } from "./relations.js";
import { archimateRetypes } from "./retypes.js";
import { editorBindings } from "../../core/project.js";

export const ARCHIMATE_PACK_VERSION = "archimate-pack/1" as const;

/** Catalogue row lookup by concrete type id. */
const ROW_BY_ID: ReadonlyMap<string, (typeof ARCHIMATE_CATALOGUE)[number]> = new Map(
  ARCHIMATE_CATALOGUE.map((row) => [row.id, row]),
);

/** Human-readable label: `BusinessRole` → `Business Role`. */
function spacedName(name: string): string {
  return name.replace(/([a-z0-9])([A-Z])/g, "$1 $2");
}

/** Search keywords: the spaced name, the raw camel-case id and the layer. */
function keywordsOf(row: (typeof ARCHIMATE_CATALOGUE)[number]): readonly string[] {
  const spaced = spacedName(row.name);
  return [spaced, row.name, row.id, row.layer, row.aspect];
}

const PALETTE: readonly EditorPaletteItem[] = ARCHIMATE_CATALOGUE.map((row) => ({
  id: row.id,
  label: spacedName(row.name),
  group: row.layer === "none" ? "other" : row.layer,
  keywords: keywordsOf(row),
  ...(row.id === "grouping" ? { isContainer: true } : {}),
  ...(row.id === "junction" ? { requiredFields: ["operator"] } : {}),
}));

function entityFields(type: string): readonly EditorFieldSchema[] {
  const row = ROW_BY_ID.get(type);
  if (row === undefined) return [];
  const fields: EditorFieldSchema[] = [];
  if (type === "junction") {
    // A Junction is named by its operator; no invented relationship name.
    fields.push({
      name: "operator",
      label: "Operator",
      kind: "enum",
      required: true,
      options: ["and", "or"],
    });
  } else {
    fields.push({
      name: "name",
      label: "Name",
      kind: "text",
      // Grouping starts empty: its name is optional.
      required: type !== "grouping",
      maxLength: 200,
    });
  }
  if (row.layer !== "none") {
    fields.push({ name: "layer", label: "Layer", kind: "enum", required: true, options: [row.layer] });
  }
  fields.push({ name: "aspect", label: "Aspect", kind: "enum", options: [row.aspect] });
  return fields;
}

const RELATION_FIELDS: Readonly<Record<string, readonly EditorFieldSchema[]>> = {
  access: [
    {
      name: "accessMode",
      label: "Access mode",
      kind: "enum",
      options: ["write", "read", "unspecified", "read-write"],
    },
  ],
  influence: [{ name: "strength", label: "Strength", kind: "text" }],
  association: [{ name: "directed", label: "Directed", kind: "boolean" }],
};

function textOf(attributes: Readonly<Record<string, AttributeValue>>, name: string): string | undefined {
  const value = attributes[name];
  return value !== undefined && value.kind === "text" ? value.value : undefined;
}

function enumOf(attributes: Readonly<Record<string, AttributeValue>>, name: string): string | undefined {
  const value = attributes[name];
  return value !== undefined && value.kind === "enum" ? value.value : undefined;
}

const measureLines = cardLineMeasurer(sceneCardMeasure(defaultCardMeasure));

/** Leaf card default box; a grouping zone starts as a frame around its parts. */
const LEAF_DEFAULT = { width: 160, height: 96 } as const;
const ZONE_DEFAULT = { width: 320, height: 220, minWidth: 160, minHeight: 120 } as const;

function measureEntity(entityType: string, attributes: Readonly<Record<string, AttributeValue>>): EditorMeasureResult {
  if (entityType === "grouping") return { ...ZONE_DEFAULT };
  const title = textOf(attributes, "name") ?? (entityType === "junction" ? (enumOf(attributes, "operator") ?? "") : "");
  const measured = measureLines({
    text: title,
    role: "title",
    availableWidth: Number.MAX_SAFE_INTEGER,
    allocatedLines: 2,
    folded: false,
  });
  // Title lines plus the notation header/body chrome of an ArchiMate card.
  const width = Math.max(LEAF_DEFAULT.width, Math.ceil(measured.width) + 48);
  const height = Math.max(LEAF_DEFAULT.height, Math.ceil(measured.height) + 56);
  return { width, height, minWidth: 96, minHeight: 48 };
}

/** Derived layer/aspect of a concrete type, from the pinned catalogue. */
function derivedOf(type: string): { layer?: string; aspect: string } | undefined {
  const row = ROW_BY_ID.get(type);
  if (row === undefined) return undefined;
  return { ...(row.layer === "none" ? {} : { layer: row.layer }), aspect: row.aspect };
}

function validateContext(context: EditorPackContext): readonly EditorReason[] {
  const reasons: EditorReason[] = [];
  for (const entity of Object.values(context.document.entities)) {
    if (entity.profile !== ARCHIMATE2_PROFILE_ID) continue;
    const row = ROW_BY_ID.get(entity.type);
    if (row === undefined) {
      reasons.push({
        code: "unknown-entity-type",
        message: `Entity ${entity.id} has unknown ArchiMate type "${entity.type}"`,
        refs: [entity.id],
      });
      continue;
    }
    if (entity.type === "junction") {
      const operator = enumOf(entity.attributes, "operator");
      if (operator === undefined || (operator !== "and" && operator !== "or")) {
        reasons.push({
          code: "junction-operator-required",
          message: `Junction ${entity.id} requires an operator of "and" or "or"`,
          refs: [entity.id],
        });
      }
    } else if (entity.type !== "grouping") {
      const name = textOf(entity.attributes, "name");
      if (name === undefined || name === "") {
        reasons.push({
          code: "name-required",
          message: `Entity ${entity.id} (${row.name}) requires a non-empty name`,
          refs: [entity.id],
        });
      }
    }
    const derived = derivedOf(entity.type);
    if (derived !== undefined) {
      // Layer is profile-required for layered types; aspect is declared but
      // optional, so only a present-but-wrong aspect is a mismatch.
      if (derived.layer !== undefined && enumOf(entity.attributes, "layer") !== derived.layer) {
        reasons.push({
          code: "derived-attribute-mismatch",
          message: `Entity ${entity.id} (${row.name}) must keep its derived layer "${derived.layer}"`,
          refs: [entity.id],
        });
      }
      const aspect = enumOf(entity.attributes, "aspect");
      if (aspect !== undefined && aspect !== derived.aspect) {
        reasons.push({
          code: "derived-attribute-mismatch",
          message: `Entity ${entity.id} (${row.name}) must keep its derived aspect "${derived.aspect}"`,
          refs: [entity.id],
        });
      }
    }
  }
  // Full Core validation on top of the pack-level derived checks.
  for (const diagnostic of validateDocument(context.document, {
    registry: allProfilesRegistry,
    bindings: editorBindings(ARCHIMATE2_PROFILE_ID),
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
        const title =
          entity === undefined
            ? ""
            : entity.type === "junction"
              ? (enumOf(entity.attributes, "operator") ?? "")
              : (textOf(entity.attributes, "name") ?? "");
        return [
          occurrence.id,
          {
            form: entity?.type === "grouping" ? ("zone" as const) : ("card" as const),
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

export const archimatePack: EditorPack<typeof ARCHIMATE2_PROFILE_ID> = {
  profile: ARCHIMATE2_PROFILE_ID,
  version: ARCHIMATE_PACK_VERSION,
  palette: PALETTE,
  fields({ kind, type }) {
    return kind === "entity" ? entityFields(type) : (RELATION_FIELDS[type] ?? []);
  },
  measure({ entityType, attributes }) {
    return measureEntity(entityType, attributes);
  },
  legalEnds(input) {
    return archimateLegalEnds(input);
  },
  relationKinds(input) {
    return archimateRelationKinds(input);
  },
  retypes(input) {
    return archimateRetypes(input);
  },
  validate(context) {
    return validateContext(context);
  },
  projectScene(input) {
    return projectScene(input);
  },
};
