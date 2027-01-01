import { CURRENT_SCHEMA_VERSION } from "@sentropic/diagram-core";
import { describe, expect, it } from "vitest";
import type { DossierDiagramVisual } from "../../src/decision-dossier/index.js";
import { dossierSceneInput } from "../../src/decision-dossier/scene.js";
import { cardLineMeasurer, defaultCardMeasure, sceneCardMeasure } from "../../src/presentation/diagramCardModel.js";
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

/** The measurer of the dossier check and of its static renderer. */
const dossierMeasurer = cardLineMeasurer(sceneCardMeasure(defaultCardMeasure));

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

  it("asks for equal cards in every dossier, with or without collapsed zones", () => {
    for (const more of [{}, { collapsed: [] }, { collapsed: ["occurrence:e.zone"] }]) expect(dossierSceneInput(generic(more)).equalCards).toBe("drawing");
  });

  describe("equal cards", () => {
    type Text = { kicker?: string; title: string; subtitle?: string; body?: string; detail?: string; footer?: string };
    /** Two zones of one card each, beside two cards. `texts` replaces the text of an entity. */
    const drawn = (texts: Record<string, Text>, anatomy: "v1" | "v2" = "v2") => {
      const zones = ["shed", "barn"];
      const input = dossierSceneInput(visual("generic@2",
        [...zones.flatMap((id) => [entity("generic@2", id, "container"), entity("generic@2", `${id}-leaf`, "node")]), entity("generic@2", "pump", "node"), entity("generic@2", "tank", "node")],
        zones.map((id) => relation("generic@2", `in-${id}`, "contains", [["parent", id], ["child", `${id}-leaf`]]))));
      const entities = Object.fromEntries(Object.entries(input.presentation.entities).map(([id, entry]) =>
        [id, { ...entry, anatomy, text: texts[id.slice("occurrence:e.".length)] ?? { title: "Tool" } }]));
      return { ...input, presentation: { ...input.presentation, entities }, measureLines: dossierMeasurer };
    };
    const states = [["shed", "barn"], ["shed"], ["barn"], []].map((ids) => ids.map((id) => `occurrence:e.${id}`)) as unknown as SceneLayoutInput["collapsed"][];
    const cardsOf = ({ containers: _containers, ...input }: ReturnType<typeof drawn>, collapsed: SceneLayoutInput["collapsed"]) => {
      const cards: { box: string; sizes: readonly (number | undefined)[]; text: string }[] = [];
      const { scene } = renderSceneSvg({ ...input, collapsed } as SceneLayoutInput, { onComponentLayout: (_node, layout) => {
        const card = "collapsed" in layout ? layout.card : layout;
        if (card === undefined) return;
        const slots = [card.kicker, card.title, card.body, card.footerLines];
        cards.push({ box: `${card.box.width}x${card.box.height}`, sizes: slots.map((lines) => lines[0]?.size), text: slots.flat().map((line) => line.text).join(" ") });
      } });
      return { cards, nodes: scene.nodes };
    };
    const full = (title: string, body = "Pots and seeds"): Text => ({ kicker: "Store", title, body, footer: "2 tools" });

    const plain = (title: string): Text => ({ title, body: "Pots and seeds" });

    it.each([
      ["a generated zone summary brings short cards to the full box", { shed: { title: "Shed" }, barn: { title: "Barn" }, pump: plain("Pump"), tank: plain("Tank") }, "460x200", [22, 32, 24, 24]],
      ["a two-line zone title brings every card to the full box", { shed: full("Greenhouse workshop"), barn: full("Barn"), pump: full("Pump"), tank: full("Tank") }, "460x200", [18, 24, 20, 18]],
      ["a long description wraps without widening its zone", { shed: full("Shed", "Annotations, diagrams, decision records and interface parts ready for use"), pump: full("Pump"), tank: full("Tank") }, "460x200", undefined],
      ["a long path of one leaf card sets the type of all", { shed: full("Shed"), pump: { ...full("Pump", "Branch of the engine"), detail: "packages/cluster-mesh/src/engine-memory" }, tank: full("Tank") }, "460x200", undefined],
    ] as const)("%s", (_name, texts, box, sizes) => {
      const seen = states.map((collapsed) => cardsOf(drawn(texts), collapsed).cards);
      const reference = seen.flat().find((card) => card.sizes.filter((size) => size !== undefined).length >= 3)!;
      if (sizes !== undefined) expect(reference.sizes).toEqual(sizes);
      for (const card of seen.flat()) {
        expect(card.box).toBe(box);
        card.sizes.forEach((size, slot) => { if (size !== undefined) expect(size).toBe(reference.sizes[slot]); });
        expect(card.text).not.toContain("…");
      }
    });

    it("keeps the text of a card whole or refuses the drawing with the card's name", () => {
      const { containers: _containers, ...input } = drawn({ barn: full("Seed barn", "A very long description ".repeat(12)) });
      const result = layoutScene({ ...input, collapsed: [] } as SceneLayoutInput);
      expect(result).toMatchObject({ status: "refused", refusals: [{ code: "card-text-overflow", refs: ["occurrence:e.barn"], message: expect.stringContaining('"Seed barn"') }] });
    });

    it("aligns rows and columns beside an open zone", () => {
      for (const collapsed of states) {
        const { nodes } = cardsOf(drawn({ shed: full("Shed"), barn: full("Barn") }), collapsed);
        const level = nodes.filter((node) => !node.occurrence.endsWith("-leaf"));
        for (const one of level) for (const other of level) {
          const sameRow = one.rect.y < other.rect.y + other.rect.height && other.rect.y < one.rect.y + one.rect.height;
          const sameColumn = one.rect.x < other.rect.x + other.rect.width && other.rect.x < one.rect.x + one.rect.width;
          if (sameRow) expect(one.rect.y).toBe(other.rect.y);
          if (sameColumn) expect(one.rect.x).toBe(other.rect.x);
        }
      }
    });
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
