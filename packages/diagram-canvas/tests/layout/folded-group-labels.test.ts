/**
 * Folded `generic@1` groups (Canvas 0.33.2): when folding leaves several
 * labelled links competing for the space between collapsed groups, a label
 * with no slot on its initial route retries through the detour and redock
 * search instead of being reported as `label-unplaced`.
 *
 * The input mirrors the Focus host (Elements `prepareDossierDiagram`): the
 * neutral fixture shared with `packages/elements/tests/diagram-svg.test.ts`,
 * a title-only presentation, the foldable generic@1 registry entry, the
 * default card measurer, and every container collapsed.
 */
import { readFileSync } from "node:fs";

import { DIAGRAM_PRESENTATION_CONTRACT_PIN } from "@sentropic/diagram-core";

import { describe, expect, it } from "vitest";

import {
  cardLineMeasurer,
  defaultCardMeasure,
  sceneCardMeasure,
} from "../../src/presentation/diagramCardModel.js";
import {
  shippedSceneBindings,
  shippedSceneRegistry,
  type SceneDocument,
  type SceneLayoutInput,
  type SceneOccurrenceRef,
} from "../../src/presentation/diagramSceneModel.js";
import { renderSceneSvg } from "../../src/presentation/renderSceneSvg.js";

const document = JSON.parse(readFileSync(
  new URL("../../../elements/tests/fixtures/dense-package-dependencies.json", import.meta.url),
  "utf8",
)) as SceneDocument;

const measure = sceneCardMeasure(defaultCardMeasure);

// generic@1 describes containment without marking its container type as
// foldable. This is a verbatim copy of Elements' foldableGenericProfile, which
// the generic@1 binding pins by content digest.
const foldableGeneric: NonNullable<ReturnType<SceneLayoutInput["registry"]["get"]>> = {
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

const registry: SceneLayoutInput["registry"] = {
  get: (id) => (id === "generic@1" ? foldableGeneric : shippedSceneRegistry.get(id)),
  has: (id) => id === "generic@1" || shippedSceneRegistry.has(id),
  list: () => ["generic@1", ...shippedSceneRegistry.list().filter((id) => id !== "generic@1")],
};
const bindings: NonNullable<SceneLayoutInput["bindings"]> = {
  schemaVersion: "1",
  rows: [
    {
      profileId: "generic@1",
      profilePin: { id: "generic@1", version: 1, contentDigest: "d3131d6e51f0ed7ce338dbbf73720f4a3b54eac3064cb6bc0e4930aaa79ee540" },
      declarationAdapter: "legacy-constraints@1",
    },
    ...shippedSceneBindings.rows,
  ],
};

function foldedInput(targetWidth?: number): SceneLayoutInput {
  const entities: Record<string, { form: "card" | "container"; text: { title: string } }> = {};
  const containers: SceneOccurrenceRef[] = [];
  for (const entity of Object.values(document.entities)) {
    const occurrence = `occurrence:e.${entity.id.slice("entity:".length)}` as SceneOccurrenceRef;
    const form = entity.type === "container" ? "container" : "card";
    const name = entity.attributes.name as { readonly value: string };
    entities[occurrence] = { form, text: { title: name.value } };
    if (form === "container") containers.push(occurrence);
  }
  return {
    document,
    registry,
    bindings,
    presentation: { contractPin: DIAGRAM_PRESENTATION_CONTRACT_PIN, entities, legends: {}, categoryTokens: [] },
    measureLines: cardLineMeasurer(measure),
    containers,
    collapsed: containers,
    phoneKeepsWideCards: true,
    legend: "none",
    ...(targetWidth === undefined ? {} : { targetWidth }),
  } as SceneLayoutInput;
}

describe("folded generic@1 group labels", () => {
  it.each([undefined, 390])("places every link label between folded groups (targetWidth %s)", (targetWidth) => {
    const drawing = renderSceneSvg(foldedInput(targetWidth), { title: "Package dependencies", measure });
    expect(drawing.result.warnings.filter(({ code }) => code === "label-unplaced")).toEqual([]);
    for (const id of ["occurrence:r.r25", "occurrence:r.r37", "occurrence:r.r39"]) {
      expect(drawing.result.labelBoxes).toHaveProperty([id]);
      expect(drawing.scene.labels.some((label) => label.occurrence === id)).toBe(true);
    }
  });
});
