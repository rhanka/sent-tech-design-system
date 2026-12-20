import { expect, it } from "vitest";
import { readDossierScene } from "../src/focus-diagrams/diagram-source.js";
import { prepareDossierDiagram } from "../src/focus-diagrams/diagram-layout.js";
import type { SceneDocument } from "@sentropic/diagram-canvas/focus-bridge";
import { fixture } from "../../../tools/diagram-first-paint/fixtures.js";

it("lists every incomplete component and container in one refusal", () => {
  const document = fixture("r7-connectors").document as SceneDocument;
  let message = "";
  try {
    prepareDossierDiagram("r7", "Incomplete", document);
  } catch (error) {
    message = String(error);
  }
  for (const entity of Object.values(document.entities)) {
    expect(message).toContain(entity.id.replace("entity:", "occurrence:e."));
  }
  expect(message).toContain("kicker and body");
  expect(message).toContain("kicker and subtitle");
});

it("accepts internal panning for compact cards in a 390 px architecture dossier", () => {
  const document = fixture("r7-connectors").document as SceneDocument;
  // Lowered flowcharts derive all required text from the node names.
  const scene = { ...document, flowchart: true };
  const { expanded, folded } = prepareDossierDiagram("r7", "Phone", scene, { targetWidth: 390 });
  for (const drawing of [expanded, folded]) {
    // DS-1: the narrow dossier path derives the owner-reference compact
    // layout — v2 (352-wide) cards that grow in height for long copy,
    // not the 460-wide v1 fallback. The drawing fits or pans at the
    // phone reading floor (>= 0.45) depending on the scene's width.
    const scaleMatch = drawing.svg.match(/data-display-scale="([^"]+)"/);
    expect(scaleMatch).not.toBeNull();
    expect(Number(scaleMatch![1])).toBeGreaterThanOrEqual(0.45);
    const cards = drawing.scene.nodes.filter(n => n.kind === "card");
    expect(cards.length).toBeGreaterThan(0);
    for (const card of cards) expect(card.rect.width).toBe(352);
  }
});

it("keeps R7 links on title-only generic@1 dossiers that cannot carry presentation extensions", () => {
  const document = fixture("r7-connectors").document as SceneDocument;
  const legacy = readDossierScene("legacy", {
    ...document, profileRefs: ["generic@1"],
    entities: Object.fromEntries(Object.entries(document.entities)
      .map(([id, entity]) => [id, { ...entity, profile: "generic@1" }])),
    relations: Object.fromEntries(Object.entries(document.relations)
      .map(([id, relation]) => [id, { ...relation, profile: "generic@1" }])),
  });
  const { expanded } = prepareDossierDiagram("legacy", "Legacy", legacy);
  expect(expanded.scene.r7Connectors).toBe(true);
  expect(expanded.scene.edges).toHaveLength(4);
});
