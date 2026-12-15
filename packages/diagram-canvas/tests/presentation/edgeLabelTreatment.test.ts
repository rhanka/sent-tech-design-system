import { describe, expect, it } from "vitest";
import { m3ProfileRegistry, shippedExecutorBindings } from "@sentropic/diagram-core";
import { connectorPath, parseConnectorPath } from "../../src/presentation/connectorPath.js";
import { cardLineMeasurer, defaultCardMeasure, sceneCardMeasure } from "../../src/presentation/diagramCardModel.js";
import {
  layoutScene,
  resolveSceneAtPaintZoom,
  resolveSceneAtZoom,
  wrapEdgeLabelWords,
  type EdgeLabelTreatment,
  type SceneLaidOut,
} from "../../src/presentation/diagramSceneModel.js";

const THEME_METRICS = {
  containerPadding: 16, zoneGutter: 96, gapMin: 96, gapMinBlock: 72, gapBase: 64, gapBaseBlock: 8,
  trackSpacing: 14, trackSpacingBlock: 7, routeSpacing: 24, routeBorderClearance: 15, labelBand: 30,
  gapMax: 240, bundleLabelMaxWidth: 320, labelMargin: 4, edgeCornerRadius: 16, linkStrokeWidth: 3.5,
  linkRelatedStrokeWidth: 3.5, linkEmphasisStrokeWidth: 5, edgeLabelSize: 18,
};

function a01Input(labelText: string, treatment?: EdgeLabelTreatment) {
  const document = {
    documentId: "document:arch", schemaVersion: { major: 1, minor: 1 }, revision: 0,
    profileRefs: ["generic@2"], typeDefinitions: {}, ports: {}, resources: {}, extensions: [],
    entities: {
      "entity:atelier": { id: "entity:atelier", profile: "generic@2", type: "container", attributes: { name: { kind: "text", value: "Atelier" } } },
      "entity:guichet": { id: "entity:guichet", profile: "generic@2", type: "node", attributes: { name: { kind: "text", value: "Guichet" } } },
      "entity:registre": { id: "entity:registre", profile: "generic@2", type: "node", attributes: { name: { kind: "text", value: "Registre" } } },
    },
    relations: {
      "relation:atelier.guichet": { id: "relation:atelier.guichet", profile: "generic@2", type: "contains", endpoints: [{ role: "parent", target: "entity:atelier" }, { role: "child", target: "entity:guichet" }], attributes: {} },
      "relation:atelier.registre": { id: "relation:atelier.registre", profile: "generic@2", type: "contains", endpoints: [{ role: "parent", target: "entity:atelier" }, { role: "child", target: "entity:registre" }], attributes: {} },
      "relation:guichet.registre": { id: "relation:guichet.registre", profile: "generic@2", type: "link", endpoints: [{ role: "source", target: "entity:guichet" }, { role: "target", target: "entity:registre" }], attributes: { label: { kind: "text", value: labelText } } },
    },
  };
  const presentation = {
    align: "left",
    entities: {
      "occurrence:e.guichet": { form: "card", text: { kicker: "PORTAIL", title: "Guichet", body: "Reçoit la demande de prêt" } },
      "occurrence:e.registre": { form: "card", text: { kicker: "APPLICATION", title: "Registre", body: "Inscrit la réservation" } },
      "occurrence:e.atelier": { form: "container", text: { kicker: "ATELIER", subtitle: "Atelier" } },
    },
    // Owner ruling of 12/12 (Rule A): every case of this file asserts the r7
    // label-box treatment, so the scene must ask for r7. The authored head is
    // the default `arrow`, so the opt-in changes no geometry.
    relations: { "occurrence:r.guichet.registre": { arrowhead: "arrow" } },
  };
  return {
    document: document as never,
    presentation: presentation as never,
    registry: m3ProfileRegistry,
    bindings: shippedExecutorBindings,
    collapsed: [] as never,
    targetWidth: 1440,
    measureLines: cardLineMeasurer(sceneCardMeasure(defaultCardMeasure)),
    metrics: THEME_METRICS,
    ...(treatment === undefined ? {} : { edgeLabelTreatment: treatment }),
  };
}

function laidScene(labelText: string, treatment?: EdgeLabelTreatment) {
  const input = a01Input(labelText, treatment);
  const laid = layoutScene(input) as SceneLaidOut;
  expect(laid.status).toBe("laid-out");
  return { input, laid };
}

const centreOnPaintedRoute = (points: readonly { x: number; y: number }[], box: { x: number; y: number; width: number; height: number }) => {
  const painted = parseConnectorPath(connectorPath(points, 16));
  const cx = box.x + box.width / 2;
  const cy = box.y + box.height / 2;
  return painted.slice(1).some((b, index) => {
    const a = painted[index]!;
    return (a.y === b.y && Math.abs(cy - a.y) <= 0.5 && cx >= Math.min(a.x, b.x) - 0.5 && cx <= Math.max(a.x, b.x) + 0.5)
      || (a.x === b.x && Math.abs(cx - a.x) <= 0.5 && cy >= Math.min(a.y, b.y) - 0.5 && cy <= Math.max(a.y, b.y) + 0.5);
  });
};

describe("wrapEdgeLabelWords", () => {
  const measure = (line: string) => line.length * 10;

  it("packs whole words greedily within the width", () => {
    expect(wrapEdgeLabelWords("inscrit le prêt", measure, 105)).toEqual(["inscrit le", "prêt"]);
  });

  it("never breaks inside a word and holds at most three lines", () => {
    const lines = wrapEdgeLabelWords("inscrit le prêt de la maison", measure, 70);
    expect(lines.length).toBeLessThanOrEqual(3);
    expect(lines.join(" ")).toBe("inscrit le prêt de la maison");
    for (const line of lines) expect(line.split(" ").every((word) => "inscrit le prêt de la maison".split(" ").includes(word))).toBe(true);
  });

  it("keeps a single word whole even past the width", () => {
    expect(wrapEdgeLabelWords("anticonstitutionnellement", measure, 40)).toEqual(["anticonstitutionnellement"]);
  });
});

describe("constrained r7 link label treatments (owner report of 09/12)", () => {
  const viewport = { viewWidth: 1440, windowHeight: 900, portrait: false, maxDisplayScale: 0.62, minReadableScale: 0.30, fitToWindow: false };

  it("wraps onto two word-boundary lines by default, pill centred on the route", () => {
    const { input, laid } = laidScene("inscrit le prêt");
    const scene = resolveSceneAtPaintZoom(laid, input, viewport, false);
    const label = scene.labels[0]!;
    const edge = scene.edges.find((candidate) => String(candidate.occurrence) === String(label.occurrence))!;
    expect(label.lines).toEqual(["inscrit le", "prêt"]);
    expect(label.onRoute).toBe(true);
    expect(centreOnPaintedRoute(edge.points, label.box)).toBe(true);
    // Wrapped narrower than the one-line pill a leader treatment keeps.
    const { input: leaderInput, laid: leaderLaid } = laidScene("inscrit le prêt", "leader");
    const leaderScene = resolveSceneAtPaintZoom(leaderLaid, leaderInput, viewport, false);
    expect(label.box.width).toBeLessThan(leaderScene.labels[0]!.box.width);
  });

  it("leaves a short label on one line", () => {
    const { input, laid } = laidScene("court");
    const scene = resolveSceneAtPaintZoom(laid, input, viewport, false);
    expect(scene.labels[0]!.lines).toEqual(["court"]);
  });

  it("option B seats the one-line pill beside the route behind a leader", () => {
    const { input, laid } = laidScene("inscrit le prêt", "leader");
    const scene = resolveSceneAtPaintZoom(laid, input, viewport, false);
    const label = scene.labels[0]!;
    const edge = scene.edges.find((candidate) => String(candidate.occurrence) === String(label.occurrence))!;
    expect(label.lines).toEqual(["inscrit le prêt"]);
    expect(label.leader).toBeDefined();
    expect(label.leader!.length).toBeGreaterThanOrEqual(2);
    expect(centreOnPaintedRoute(edge.points, label.box)).toBe(false);
  });

  it("option C centres the one-line pill on the longest segment", () => {
    const { input, laid } = laidScene("inscrit le prêt", "longer-segment");
    const scene = resolveSceneAtPaintZoom(laid, input, viewport, false);
    const label = scene.labels[0]!;
    const edge = scene.edges.find((candidate) => String(candidate.occurrence) === String(label.occurrence))!;
    expect(label.lines).toEqual(["inscrit le prêt"]);
    let best = { length: -1, mid: { x: 0, y: 0 } };
    for (let index = 1; index < edge.points.length; index += 1) {
      const a = edge.points[index - 1]!;
      const b = edge.points[index]!;
      const length = Math.abs(b.x - a.x) + Math.abs(b.y - a.y);
      if (length > best.length) best = { length, mid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } };
    }
    expect(label.box.x + label.box.width / 2).toBeCloseTo(best.mid.x, 6);
    expect(label.box.y + label.box.height / 2).toBeCloseTo(best.mid.y, 6);
  });

  it("holds the 8 px floor (owner ruling of 11/12)", () => {
    const { input, laid } = laidScene("inscrit le prêt");
    const atPhoneFit = resolveSceneAtZoom(laid, input, 0.322);
    expect(atPhoneFit.overviewEdgeLabelSize).toBe(25.34375);
    const rendered = atPhoneFit.overviewEdgeLabelSize! * 0.322;
    expect(rendered).toBeGreaterThanOrEqual(8);
    expect(rendered).toBeLessThan(8.3);
    // Above the floor zoom the label is the plain 18 world units.
    expect(resolveSceneAtZoom(laid, input, 0.62).overviewEdgeLabelSize).toBeUndefined();
  });
});
