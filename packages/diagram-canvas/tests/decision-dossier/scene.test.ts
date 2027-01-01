import { CURRENT_SCHEMA_VERSION } from "@sentropic/diagram-core";
import { describe, expect, it } from "vitest";
import type { DossierDiagramVisual } from "../../src/decision-dossier/index.js";
import { dossierSceneInput } from "../../src/decision-dossier/scene.js";
import { layoutScene, resolveScene, DEFAULT_SCENE_TARGET_WIDTH, type SceneLayoutInput } from "../../src/presentation/diagramSceneModel.js";
import { renderSceneSvg } from "../../src/presentation/renderSceneSvg.js";
import { pinnedMeasurer } from "../layout/dc2a/scenes.js";

const entity = (profile: string, id: string, type: string) =>
  ({ id: `entity:${id}`, profile, type, attributes: { name: { kind: "text", value: id.toUpperCase() } } });
const relation = (profile: string, id: string, type: string, ends: readonly (readonly [string, string])[]) =>
  ({ id: `relation:${id}`, profile, type, endpoints: ends.map(([role, target]) => ({ role, target: `entity:${target}` })), attributes: {} });
const keyed = <T extends { id: string }>(items: readonly T[]) => Object.fromEntries(items.map((item) => [item.id, item]));
const visual = (profile: string, entities: readonly { id: string }[], relations: readonly { id: string }[], more: object = {}): DossierDiagramVisual => ({
  id: "scene",
  kind: "diagram",
  title: "Scene",
  scene: {
    documentId: "document:scene", schemaVersion: CURRENT_SCHEMA_VERSION, revision: 1, profileRefs: [profile], typeDefinitions: {},
    entities: keyed(entities), relations: keyed(relations), ports: {}, resources: {}, extensions: [],
  },
  ...more,
});
const generic = (more?: object) => visual(
  "generic@2",
  [entity("generic@2", "zone", "container"), entity("generic@2", "a", "node"), entity("generic@2", "b", "node")],
  [relation("generic@2", "in", "contains", [["parent", "zone"], ["child", "a"]]), relation("generic@2", "ab", "link", [["source", "a"], ["target", "b"]])],
  more,
);

describe("dossierSceneInput", () => {
  it("derives a presentation from the scene and lists the foldable zones only", () => {
    const input = dossierSceneInput(generic());
    expect(input.containers).toEqual(["occurrence:e.zone"]);
    expect(input.presentation.entities["occurrence:e.a"]).toMatchObject({ form: "card", text: { title: "A" } });
    expect(input).toMatchObject({ targetWidth: DEFAULT_SCENE_TARGET_WIDTH, collapsed: [], legend: "none" });
  });

  it("lays out open and folded", () => {
    const { containers, collapsed: _collapsed, ...input } = dossierSceneInput(generic());
    const nodes = (collapsed: SceneLayoutInput["collapsed"]) => {
      const result = layoutScene({ ...input, measureLines: pinnedMeasurer, collapsed });
      if (result.status !== "laid-out") throw new Error(JSON.stringify(result));
      return resolveScene(result, { ...input, measureLines: pinnedMeasurer }).nodes.map(({ occurrence }) => occurrence).sort();
    };
    expect(nodes([])).toEqual(["occurrence:e.a", "occurrence:e.b", "occurrence:e.zone"]);
    expect(nodes(containers)).toEqual(["occurrence:e.b", "occurrence:e.zone"]);
  });

  it("frames an ArchiMate element that carries others", () => {
    const input = dossierSceneInput(visual(
      "archimate@2",
      [entity("archimate@2", "org", "business-actor"), entity("archimate@2", "team", "business-actor")],
      [relation("archimate@2", "in", "groupingContainment", [["parent", "org"], ["child", "team"]])],
    ));
    expect(input.containers).toEqual(["occurrence:e.org"]);
    expect(input.presentation.entities["occurrence:e.team"]).toMatchObject({ form: "card", text: { kicker: "business actor", title: "TEAM" } });
    expect(input.metrics).toBeDefined();
  });

  it("matches the type of folded zones only where the dossier opens them folded, never in ArchiMate", () => {
    expect(dossierSceneInput(generic({ collapsed: ["occurrence:e.zone"] })).matchFoldedType).toBe(true);
    for (const more of [{}, { collapsed: [] }]) expect(dossierSceneInput(generic(more))).not.toHaveProperty("matchFoldedType");
    const org = entity("archimate@2", "org", "grouping");
    expect(dossierSceneInput(visual("archimate@2", [org], [], { collapsed: ["occurrence:e.org"] }))).not.toHaveProperty("matchFoldedType");
  });

  it("keeps the type of every card unless the scene asks for matching folded zones", () => {
    const zones = ["short", "long"];
    const drawn = visual("generic@2",
      zones.flatMap((id) => [entity("generic@2", id, "container"), entity("generic@2", `${id}-leaf`, "node")]),
      zones.map((id) => relation("generic@2", `in-${id}`, "contains", [["parent", id], ["child", `${id}-leaf`]])),
      { collapsed: ["occurrence:e.short", "occurrence:e.long"] });
    const { containers: _containers, matchFoldedType, presentation, ...input } = dossierSceneInput(drawn);
    const text = (title: string) => ({ kicker: "Store", title, body: "Pots, seeds and hand tools", footer: "2 tools" });
    const entities = {
      ...presentation.entities,
      "occurrence:e.short": { form: "container" as const, anatomy: "v1" as const, text: text("Shed") },
      "occurrence:e.long": { form: "container" as const, anatomy: "v1" as const, text: text("Greenhouse workshop") },
    };
    const titles = (extra: object) => {
      const { svg } = renderSceneSvg({ ...input, ...extra, presentation: { ...presentation, entities }, measureLines: pinnedMeasurer } as SceneLayoutInput);
      return Object.fromEntries([...svg.matchAll(/st-diagramCard-title"[^>]*font-size="(\d+)"[^>]*>([^<]+)/g)].map(([, size, title]) => [title, Number(size)]));
    };
    expect(titles({})).toEqual({ Shed: 32, "Greenhouse workshop": 24 });
    expect(titles({ matchFoldedType })).toEqual({ Shed: 24, "Greenhouse workshop": 24 });
  });

  it("leaves the boxes of a notation profile to its painter", () => {
    expect(dossierSceneInput(visual("erd@1", [entity("erd@1", "t", "table")], []))).toMatchObject({ presentation: { entities: {} }, containers: [] });
    expect(dossierSceneInput(visual("state@1", [], [])).targetWidth).toBe(640);
  });

  it("reads the presentation stored in the scene, and lets the visual override it", () => {
    const stored = generic();
    (stored.scene["extensions"] as unknown[]).push({
      namespace: "sentropic:diagram-presentation", schemaVersion: "2", scope: { kind: "document" }, validation: "validated",
      source: JSON.stringify({ legend: "right", entities: { "entity:a": { text: { kicker: "Core" }, status: "proposed" } } }),
    });
    const input = dossierSceneInput(stored);
    expect(input.legend).toBe("right");
    expect(input.presentation.entities["occurrence:e.a"]).toMatchObject({ anatomy: "v2", proposed: true, text: { title: "A", kicker: "Core" } });
    expect(input.presentation.entities["occurrence:e.a"]).not.toHaveProperty("status");
    const presentation = { ...input.presentation, entities: {} };
    expect(dossierSceneInput({ ...stored, presentation: presentation as never }).presentation).toBe(presentation);
  });
});
