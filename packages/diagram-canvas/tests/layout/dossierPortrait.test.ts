import { describe, expect, it } from "vitest";
import {
  DIAGRAM_PRESENTATION_V2_CONTRACT_PIN, documentRef, entityRef, occurrenceRef, relationRef,
  lowerLayoutHintsV2, type SemanticDocument,
} from "@sentropic/diagram-core";
import { ARCHIMATE_CARD } from "../../src/layout/archimateGeometry.js";
import { archimateCaptions } from "../../src/presentation/archimateLabels.js";
import { cardLineMeasurer, defaultCardMeasure, sceneCardMeasure } from "../../src/presentation/diagramCardModel.js";
import { shippedSceneBindings, shippedSceneRegistry, type SceneLayoutInput } from "../../src/presentation/diagramSceneModel.js";
import { renderSceneSvg } from "../../src/presentation/renderSceneSvg.js";

const home = entityRef("home");
const left = entityRef("left");
const right = entityRef("right");

function input(): SceneLayoutInput {
  const profile = "archimate@2";
  const card = (id: typeof left, value: string): SemanticDocument["entities"][string] => ({
    id, profile, type: "application-component", attributes: {
      name: { kind: "text", value },
      layer: { kind: "enum", value: "application" },
      aspect: { kind: "enum", value: "active" },
    },
  });
  const contains = (name: string, child: typeof left): SemanticDocument["relations"][string] => ({
    id: relationRef(name), profile, type: "groupingContainment", attributes: {},
    endpoints: [{ role: "parent", target: home }, { role: "child", target: child }],
  });
  return {
    document: {
      documentId: documentRef("portrait-test"), schemaVersion: { major: 1, minor: 1 },
      revision: 0, profileRefs: [profile], typeDefinitions: {}, ports: {}, resources: {}, extensions: [],
      entities: {
        [home]: { id: home, profile, type: "grouping", attributes: {
          name: { kind: "text", value: "Workshop" }, aspect: { kind: "enum", value: "composite" },
        } },
        [left]: card(left, "Reader"),
        [right]: card(right, "Writer"),
      },
      relations: {
        "relation:left": contains("left", left),
        "relation:right": contains("right", right),
      },
    },
    registry: shippedSceneRegistry, bindings: shippedSceneBindings, collapsed: [], targetWidth: 390,
    measureLines: cardLineMeasurer(sceneCardMeasure(defaultCardMeasure)),
    presentation: {
      contractPin: DIAGRAM_PRESENTATION_V2_CONTRACT_PIN, legends: {}, categoryTokens: [],
      entities: {
        [occurrenceRef("e.home")]: { form: "container", anatomy: "v2", text: { title: "Workshop" } },
        [occurrenceRef("e.left")]: { form: "card", anatomy: "v2", text: { title: "Reader" } },
        [occurrenceRef("e.right")]: { form: "card", anatomy: "v2", text: { title: "Writer" } },
      },
    },
    hints: lowerLayoutHintsV2({
      vocabulary: "ds-layout-hints@2", mode: "stage-columns",
      grids: {
        root: { stage_columns: ["main"], transverse_bands: [{ id: "group", items: [home] }], cells: { [home]: { column: "main" } } },
        [home]: { transverse_bands: [{ id: "pair", items: [left, right] }] },
      },
    }),
    phoneKeepsWideCards: true,
  };
}

describe("standalone dossier portrait geometry", () => {
  it("sizes a frame from its two full-size cards in an implicit two-column grid", () => {
    const source = input();
    const narrow = renderSceneSvg(source).scene.nodes;
    const oldFrame = narrow.find(node => node.kind === "zone")!.rect;
    expect(oldFrame.width).toBe(380);
    expect(narrow.some(node => node.kind === "card" && node.rect.x + node.rect.width > oldFrame.x + oldFrame.width)).toBe(true);

    const { scene } = renderSceneSvg({ ...source, compactPortrait: true });
    const frame = scene.nodes.find(node => node.kind === "zone")!.rect;
    const cards = scene.nodes.filter(node => node.kind === "card").map(node => node.rect).sort((a, b) => a.x - b.x);
    expect(cards).toHaveLength(2);
    expect(cards[0]!.y).toBe(cards[1]!.y);
    expect(cards[0]!.x + cards[0]!.width).toBeLessThan(cards[1]!.x);
    for (const card of cards) {
      expect(card.width).toBe(ARCHIMATE_CARD.width);
      expect(card.height).toBe(ARCHIMATE_CARD.height);
      expect(card.x).toBeGreaterThan(frame.x);
      expect(card.x + card.width).toBeLessThan(frame.x + frame.width);
    }
    const folded = renderSceneSvg({ ...source, compactPortrait: true, collapsed: [occurrenceRef("e.home")] });
    expect(folded.scene.nodes.filter(node => node.kind === "card")).toHaveLength(0);
  });

  it("reproduces the ArchiMate margin fallback 595 units from its line", () => {
    const [card] = renderSceneSvg(input()).scene.nodes.filter(node => node.kind === "card");
    const occurrence = occurrenceRef("r.caption");
    const nodes = [
      { x: 0, y: 0, width: 260, height: 146 }, { x: 300, y: 0, width: 260, height: 146 },
      { x: 0, y: -170, width: 560, height: 170 }, { x: 0, y: 146, width: 560, height: 510 },
    ].map(rect => ({ ...card!, rect }));
    const [caption] = archimateCaptions(new Map([[occurrence, { label: "Reads", labelPlacement: "beside" }]]), [{
      occurrence, directed: false, arrows: [], points: [{ x: 260, y: 73 }, { x: 300, y: 73 }],
    }], nodes, [], () => ({ width: 148, height: 18, lines: ["Reads"], overflow: false }), 1, 0);
    expect(caption?.box.y).toBe(73 + 595);
    expect(caption?.leader).toBeUndefined();
  });
});
