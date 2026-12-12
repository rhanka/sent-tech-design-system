import { describe, expect, it } from "vitest";
import { m3ProfileRegistry, shippedExecutorBindings } from "@sentropic/diagram-core";
import { cardLineMeasurer, defaultCardMeasure, sceneCardMeasure } from "../../src/presentation/diagramCardModel.js";
import {
  layoutScene,
  resolveSceneAtPaintZoom,
  sceneFit,
  scenePlacement,
  type SceneLaidOut,
} from "../../src/presentation/diagramSceneModel.js";

/**
 * Owner ruling of 12/12 (Rule A), regression coverage: the r7 label box is the
 * contract of the scenes that explicitly ask for r7 (`asksForR7`), whatever the
 * viewport width or container membership. A `generic@2` scene with no authored
 * connector style takes the r7 *route* and keeps its own measured label boxes.
 *
 * The recorded boxes below were measured on this fixture away from the code
 * under test: each row is (opt-in, containers, viewport width) and the values
 * are frozen, so a change of the scope rule shows up as a diff here.
 */

const THEME_METRICS = {
  containerPadding: 16, zoneGutter: 96, gapMin: 96, gapMinBlock: 72, gapBase: 64, gapBaseBlock: 8,
  trackSpacing: 14, trackSpacingBlock: 7, routeSpacing: 24, routeBorderClearance: 15, labelBand: 30,
  gapMax: 240, bundleLabelMaxWidth: 320, labelMargin: 4, edgeCornerRadius: 16, linkStrokeWidth: 3.5,
  linkRelatedStrokeWidth: 3.5, linkEmphasisStrokeWidth: 5, edgeLabelSize: 18,
};

interface Options {
  readonly r7?: boolean;
  readonly containers?: boolean;
}

function sceneInput(labelText: string, targetWidth: number, options: Options = {}) {
  const containers = options.containers !== false;
  const document = {
    documentId: "document:arch", schemaVersion: { major: 1, minor: 1 }, revision: 0,
    profileRefs: ["generic@2"], typeDefinitions: {}, ports: {}, resources: {}, extensions: [],
    entities: {
      ...(containers ? { "entity:atelier": { id: "entity:atelier", profile: "generic@2", type: "container", attributes: { name: { kind: "text", value: "Atelier" } } } } : {}),
      "entity:guichet": { id: "entity:guichet", profile: "generic@2", type: "node", attributes: { name: { kind: "text", value: "Guichet" } } },
      "entity:registre": { id: "entity:registre", profile: "generic@2", type: "node", attributes: { name: { kind: "text", value: "Registre" } } },
    },
    relations: {
      ...(containers ? {
        "relation:atelier.guichet": { id: "relation:atelier.guichet", profile: "generic@2", type: "contains", endpoints: [{ role: "parent", target: "entity:atelier" }, { role: "child", target: "entity:guichet" }], attributes: {} },
        "relation:atelier.registre": { id: "relation:atelier.registre", profile: "generic@2", type: "contains", endpoints: [{ role: "parent", target: "entity:atelier" }, { role: "child", target: "entity:registre" }], attributes: {} },
      } : {}),
      "relation:guichet.registre": { id: "relation:guichet.registre", profile: "generic@2", type: "link", endpoints: [{ role: "source", target: "entity:guichet" }, { role: "target", target: "entity:registre" }], attributes: { label: { kind: "text", value: labelText } } },
    },
  };
  const presentation = {
    align: "left",
    entities: {
      "occurrence:e.guichet": { form: "card", text: { kicker: "PORTAIL", title: "Guichet", body: "Reçoit la demande de prêt" } },
      "occurrence:e.registre": { form: "card", text: { kicker: "APPLICATION", title: "Registre", body: "Inscrit la réservation" } },
      ...(containers ? { "occurrence:e.atelier": { form: "container", text: { kicker: "ATELIER", subtitle: "Atelier" } } } : {}),
    },
    // The only difference between the two scopes: this authored style. It is
    // the default `arrow` head, so the route is unchanged.
    ...(options.r7 === true ? { relations: { "occurrence:r.guichet.registre": { arrowhead: "arrow" } } } : {}),
  };
  return {
    document: document as never,
    presentation: presentation as never,
    registry: m3ProfileRegistry,
    bindings: shippedExecutorBindings,
    collapsed: [] as never,
    targetWidth,
    measureLines: cardLineMeasurer(sceneCardMeasure(defaultCardMeasure)),
    metrics: THEME_METRICS,
  };
}

const viewportOf = (width: number, height: number) => (
  { viewWidth: width, windowHeight: height, portrait: false, maxDisplayScale: 0.62, minReadableScale: 0.30, fitToWindow: false }
);

const HEIGHTS = new Map<number, number>([[340, 736], [360, 800], [412, 915], [1440, 900]]);

interface Recorded {
  readonly r7: boolean;
  readonly containers: boolean;
  readonly width: number;
  readonly zoom: number;
  readonly box: readonly [number, number, number, number];
  readonly lines: readonly string[];
}

const RECORDED: readonly Recorded[] = [
  { r7: false, containers: true, width: 340, zoom: 0.313, box: [480.04, 351.263889, 117.42, 22], lines: ["inscrit le prêt"] },
  { r7: false, containers: true, width: 360, zoom: 0.332, box: [480.04, 351.263889, 117.42, 22], lines: ["inscrit le prêt"] },
  { r7: false, containers: true, width: 412, zoom: 0.38, box: [480.04, 351.263889, 117.42, 22], lines: ["inscrit le prêt"] },
  { r7: false, containers: true, width: 1440, zoom: 0.62, box: [480.04, 351.263889, 117.42, 22], lines: ["inscrit le prêt"] },
  { r7: false, containers: false, width: 340, zoom: 0.332, box: [171.29, -33.7, 117.42, 22], lines: ["inscrit le prêt"] },
  { r7: false, containers: false, width: 360, zoom: 0.352, box: [171.29, -33.7, 117.42, 22], lines: ["inscrit le prêt"] },
  { r7: false, containers: false, width: 412, zoom: 0.403, box: [171.29, -33.7, 117.42, 22], lines: ["inscrit le prêt"] },
  { r7: false, containers: false, width: 1440, zoom: 0.62, box: [449.29, -53.511111, 117.42, 22], lines: ["inscrit le prêt"] },
  { r7: true, containers: true, width: 340, zoom: 0.313, box: [491.75421, 190.71875, 80.491579, 105.3125], lines: ["inscrit", "le", "prêt"] },
  { r7: true, containers: true, width: 360, zoom: 0.332, box: [498.422778, 194.1875, 80.654445, 98.375], lines: ["inscrit", "le", "prêt"] },
  { r7: true, containers: true, width: 412, zoom: 0.38, box: [495.091284, 214.729167, 73.817433, 57.291667], lines: ["inscrit", "le prêt"] },
  { r7: true, containers: true, width: 1440, zoom: 0.62, box: [491.617328, 219.375, 80.765344, 48], lines: ["inscrit le", "prêt"] },
  { r7: true, containers: false, width: 340, zoom: 0.332, box: [147.050747, -59.487153, 165.898507, 35.524306], lines: ["inscrit le prêt"] },
  { r7: true, containers: false, width: 360, zoom: 0.352, box: [151.793715, -54.796528, 156.412569, 33.493056], lines: ["inscrit le prêt"] },
  { r7: true, containers: false, width: 412, zoom: 0.403, box: [439.70125, -76.025, 136.5975, 29.25], lines: ["inscrit le prêt"] },
  { r7: true, containers: false, width: 1440, zoom: 0.62, box: [447.29, -74.4, 121.42, 26], lines: ["inscrit le prêt"] },
];

function resolveRecorded(record: Recorded) {
  const height = HEIGHTS.get(record.width)!;
  const input = sceneInput("inscrit le prêt", record.width, { r7: record.r7, containers: record.containers });
  const laid = layoutScene(input) as SceneLaidOut;
  if (laid.status !== "laid-out") throw new Error("scene refused: " + laid.status);
  const scene = resolveSceneAtPaintZoom(laid, input, viewportOf(record.width, height), false);
  if (scene.bounds === undefined) throw new Error("scene without bounds");
  const fit = sceneFit({ bounds: scene.bounds, ...viewportOf(record.width, height) });
  const placement = scenePlacement(scene.bounds, fit.zoom, fit);
  const label = scene.labels.find((candidate) => String(candidate.occurrence).includes("guichet.registre"))!;
  return { scene, fit, placement, label };
}

describe("r7 label contract scope (Rule A, owner ruling of 12/12)", () => {
  it.each(RECORDED)(
    "opt-in=$r7 containers=$containers at $width px keeps its recorded box",
    (record) => {
      const { scene, fit, label } = resolveRecorded(record);
      // The scope rule itself: the contract follows the opt-in only.
      expect(scene.r7LabelContract).toBe(record.r7);
      // The 8.16 px readability floor enlarges the label below paint zoom
      // 0.4533; above it an r7 scene paints its plain 18 world units.
      if (record.r7) expect(scene.overviewEdgeLabelSize === undefined).toBe(record.zoom > 0.45);
      else expect(scene.overviewEdgeLabelSize).toBeUndefined();
      expect(label.lines).toEqual(record.lines);
      expect(fit.zoom).toBeCloseTo(record.zoom, 6);
      const [x, y, width, height] = record.box;
      expect(label.box.x).toBeCloseTo(x, 3);
      expect(label.box.y).toBeCloseTo(y, 3);
      expect(label.box.width).toBeCloseTo(width, 3);
      expect(label.box.height).toBeCloseTo(height, 3);
    },
  );

  it.each(RECORDED)(
    "opt-in=$r7 containers=$containers at $width px never scrolls horizontally",
    (record) => {
      const { placement } = resolveRecorded(record);
      // Rule A keeps the blanket scenes fitting and promises the opted-in r7
      // scene fits too, on a phone as well: the fit may unzoom to the readable
      // floor, it may never ask for a horizontal scrollbar.
      expect(placement.overflowX).toBe(false);
    },
  );

  it.each([true, false])("re-resolving desktop -> phone -> desktop is stable (r7=$0)", (r7) => {
    const digest = (width: number) => {
      const height = HEIGHTS.get(width)!;
      const input = sceneInput("inscrit le prêt", 1440, { r7 });
      const laid = layoutScene(input) as SceneLaidOut;
      const scene = resolveSceneAtPaintZoom(laid, input, viewportOf(width, height), false);
      const label = scene.labels.find((candidate) => String(candidate.occurrence).includes("guichet.registre"))!;
      return JSON.stringify({
        box: [label.box.x, label.box.y, label.box.width, label.box.height],
        lines: label.lines,
        bounds: scene.bounds === undefined ? null : [scene.bounds.width, scene.bounds.height],
      });
    };
    const desktop = digest(1440);
    const phone = digest(340);
    expect(digest(1440)).toBe(desktop);
    expect(phone).not.toBe("");
    // The phone label is the same scene at another paint zoom: same words.
    expect(JSON.parse(phone).lines.join(" ")).toBe(JSON.parse(desktop).lines.join(" "));
  });

  it("keeps the opted-in pill clear of both cards at 340, 360, 412 and 1440", () => {
    for (const width of [340, 360, 412, 1440] as const) {
      const record = RECORDED.find((candidate) => candidate.r7 && candidate.containers && candidate.width === width)!;
      const { scene, label } = resolveRecorded(record);
      for (const card of scene.nodes.filter((node) => node.kind === "card")) {
        const gap = Math.max(
          card.rect.x - (label.box.x + label.box.width), label.box.x - (card.rect.x + card.rect.width),
          card.rect.y - (label.box.y + label.box.height), label.box.y - (card.rect.y + card.rect.height),
        );
        expect(gap, `${width} ${String(card.occurrence)}`).toBeGreaterThan(0);
      }
    }
  });
});
