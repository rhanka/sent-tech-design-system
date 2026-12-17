import { expect, it } from "vitest";
import { prepareDossierDiagram } from "../src/focus-diagrams/diagram-layout.js";
import { r7ConnectorsFixture } from "../../diagram-canvas/test-support/r7ConnectorsFixture.js";

it("lists every incomplete component and container in one refusal", () => {
  const { document } = r7ConnectorsFixture();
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

it("accepts internal panning for full cards in a 390 px architecture dossier", () => {
  const { document } = r7ConnectorsFixture();
  // Lowered flowcharts derive all required text from the node names.
  const scene = { ...document, flowchart: true };
  const { expanded, folded } = prepareDossierDiagram("r7", "Phone", scene, { targetWidth: 390 });
  for (const drawing of [expanded, folded]) {
    expect(drawing.svg).toContain('data-pans="true"');
    expect(drawing.svg).toContain('data-display-scale="0.45"');
    const cards = drawing.scene.nodes.filter(n => n.kind === "card");
    expect(cards.length).toBeGreaterThan(0);
    for (const card of cards) expect(card.rect).toMatchObject({ width: 460, height: 200 });
  }
});
