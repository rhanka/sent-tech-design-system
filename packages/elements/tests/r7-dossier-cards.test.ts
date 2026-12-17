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
