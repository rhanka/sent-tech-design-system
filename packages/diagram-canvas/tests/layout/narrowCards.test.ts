import {
  defaultProfileRegistry, DIAGRAM_PRESENTATION_CONTRACT_PIN, occurrenceRef,
} from "@sentropic/diagram-core";
import { describe, expect, it } from "vitest";
import { DEFAULT_MIN_READABLE_SCALE, NARROW_FIT_ASPECT } from "../../src/camera.js";
import { narrowCardRows } from "../../src/layout/pack.js";
import { cardLineMeasurer, defaultCardMeasure, layoutCard, sceneCardMeasure } from "../../src/presentation/diagramCardModel.js";
import { distanceToPolyline, expandRect, polylineIntersectsRect } from "../../src/geometry.js";
import { layoutScene, resolveSceneAtZoom, sceneFit, scenePlacement, type SceneLayoutInput } from "../../src/presentation/diagramSceneModel.js";
import { renderSceneSvg } from "../../src/presentation/renderSceneSvg.js";
import { buildDocument } from "./fixtures.js";

const measure = sceneCardMeasure(defaultCardMeasure);

describe("portrait card layout", () => {
  it("pairs five siblings at 390 px and retains every populated field", () => {
    const ids = ["a", "b", "c", "d", "e"];
    const kicker = "Portfolio governance and ecosystem access";
    const title = "A long title that wraps across the portrait card header";
    const body = "A description with enough text to occupy more than the usual number of lines.";
    const footer = "Maintained by the governance and architecture team";
    const presentation: SceneLayoutInput["presentation"] = {
      contractPin: DIAGRAM_PRESENTATION_CONTRACT_PIN,
      entities: Object.fromEntries(ids.map(id => [occurrenceRef(`e.${id}`), {
        form: "card", anatomy: "v2", icon: "none", text: { kicker, title, body, footer },
      }])),
      legends: {},
      categoryTokens: [],
    };
    const input: SceneLayoutInput = {
      document: buildDocument({ nodes: ids, links: [] }),
      registry: defaultProfileRegistry,
      presentation,
      measureLines: cardLineMeasurer(measure),
      collapsed: [],
      targetWidth: 390,
    };
    const result = layoutScene(input);
    expect(result.status).toBe("laid-out");
    if (result.status !== "laid-out") return;
    expect(result.fit).toMatchObject({ narrowCards: true, pans: false });
    expect(result.fit.zoom).toBeGreaterThanOrEqual(DEFAULT_MIN_READABLE_SCALE);
    const boxes = Object.values(result.view.entityOccurrences).map(occurrence => occurrence.geometry!);
    expect(boxes.map(box => box.y)).toEqual([boxes[0]!.y, boxes[0]!.y, boxes[2]!.y, boxes[2]!.y, boxes[4]!.y]);
    expect(boxes[2]!.y).toBeGreaterThanOrEqual(boxes[0]!.y + boxes[0]!.height);
    expect(boxes[4]!.y).toBeGreaterThanOrEqual(boxes[2]!.y + boxes[2]!.height);
    expect(boxes[1]!.x).toBeGreaterThanOrEqual(boxes[0]!.x + boxes[0]!.width);

    const card = layoutCard({ entityId: "a", kicker, title, body: [body], footer, icon: "none", anatomy: "v2", completeText: true }, measure);
    expect(boxes[0]!.height).toBe(card.box.height);
    expect(card.kicker.map(line => line.text).join(" ")).toBe(kicker);
    expect(card.title.map(line => line.text).join(" ")).toBe(title);
    expect(card.body.map(line => line.text).join(" ")).toBe(body);
    expect(card.footerLines.map(line => line.text).join(" ")).toBe(footer);
    expect(renderSceneSvg(input, { measure }).svg).not.toContain("…");
  });

  it("keeps a wider sibling on its own row and pairs the next two", () => {
    const boxes = [900, 460, 460].map(width => ({ width, height: 200 }));
    expect(narrowCardRows(boxes, 1200, () => 24)).toEqual([[0], [1, 2]]);
  });

  it("should attach each portrait connector label to its own routed segment and clear other shafts", () => {
    const ids = ["a", "b", "c", "d", "e"];
    const input: SceneLayoutInput = {
      document: buildDocument({ nodes: ids, links: [
        ["ab", "a", "b", "Surfaces d’accès"],
        ["ac", "a", "c", "Diagram Graphs"],
        ["ce", "c", "e", "Harnais et collaboration"],
      ] }),
      registry: defaultProfileRegistry,
      presentation: {
        contractPin: DIAGRAM_PRESENTATION_CONTRACT_PIN,
        entities: Object.fromEntries(ids.map(id => [occurrenceRef(`e.${id}`), {
          form: "card", anatomy: "v2", icon: "none", text: { title: id },
        }])),
        legends: {}, categoryTokens: [],
      },
      measureLines: cardLineMeasurer(measure),
      collapsed: [],
      targetWidth: 390,
    };
    const result = layoutScene(input);
    if (result.status !== "laid-out") throw new Error("Expected a laid-out scene");
    const scene = resolveSceneAtZoom(result, input, 0.35);
    expect(scene.labels).toHaveLength(3);
    for (const label of scene.labels) {
      const edge = scene.edges.find(edge => edge.occurrence === label.occurrence)!;
      const name = label.lines.join(" ");
      if (label.leader === undefined) {
        expect(polylineIntersectsRect(edge.points, label.box), name).toBe(true);
        // RD-26 r9: the hole is the pill box carried outward by the mask pad, so
        // a stroke cut there keeps the label margin instead of ending flush
        // against the pill that hides it.
        const pad = scene.labelInkMask?.pad ?? 0;
        expect(scene.connectorCutouts, name).toContainEqual({
          x: label.box.x - pad, y: label.box.y - pad,
          width: label.box.width + 2 * pad, height: label.box.height + 2 * pad,
        });
      } else {
        expect(distanceToPolyline(label.leader[0]!, edge.points), name).toBeCloseTo(0);
        expect(polylineIntersectsRect(label.leader, label.box), name).toBe(true);
        expect(scene.connectorCutouts).not.toContainEqual(label.box);
      }
      for (const other of scene.edges.filter(candidate => candidate !== edge)) {
        expect(polylineIntersectsRect(other.points, expandRect(label.box, 1)), name).toBe(false);
      }
    }
  });

  it("uses the portrait height and scrolls a tall scene at a width-fitting scale", () => {
    const bounds = { x: 0, y: 0, width: 920, height: 4000 };
    const viewport = { viewWidth: 390, windowHeight: 844, portrait: true };
    const fit = sceneFit({ bounds, ...viewport });
    expect(fit.fitHeight).toBeCloseTo(390 / NARROW_FIT_ASPECT);
    expect(fit.zoom).toBeGreaterThan(DEFAULT_MIN_READABLE_SCALE);
    expect(scenePlacement(bounds, fit.zoom, fit)).toMatchObject({ overflowX: false, overflowY: true });
    const overview = sceneFit({ bounds, ...viewport, unconstrained: true });
    expect(overview.zoom).toBeLessThan(DEFAULT_MIN_READABLE_SCALE);
    expect(overview.pans).toBe(false);
  });
});
