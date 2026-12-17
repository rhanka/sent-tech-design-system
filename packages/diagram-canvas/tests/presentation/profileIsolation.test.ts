import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import {
  DIAGRAM_PRESENTATION_V2_CONTRACT_PIN,
  ARCHIMATE2_PROFILE_ID,
  enumeration,
  text,
  m3ProfileRegistry,
  shippedExecutorBindings,
  type SemanticDocument,
} from "@sentropic/diagram-core";
import { describe, expect, it } from "vitest";
import { isArchimateDocument, withArchimateMetrics } from "../../src/layout/archimateGeometry.js";
import { layoutScene } from "../../src/presentation/diagramSceneModel.js";
import { cardLineMeasurer } from "../../src/presentation/diagramCardModel.js";
import { renderSceneSvg } from "../../src/presentation/renderSceneSvg.js";
import { processStageFixture14, processStageFixture6 } from "../../test-support/processStageFixtures.js";
import { hCondInput } from "../layout/dc2a/h-cond.js";
import { ownerInput } from "../layout/dc2a/owner-fixtures.js";

// generic@2 renders byte for byte what `main` renders. The digests in
// profile-isolation.digests.json were produced by running this very file against the
// source of `main` (before the archimate@2 Sparx notation); a drift here means the
// archimate@2 work leaked into another profile. Set PROFILE_ISOLATION_WRITE=1 to rewrite.
//
// The two `process@1` rows are the recorded exception: PR #456 sizes the wide
// workflow arrowheads at their paint zoom (a 12 px label may not sit beside a
// 33 world px head), which is a deliberate own-profile change, measured at
// targetWidth 1280. Disabling that one block reproduces the pre-#456 digests, so
// these rows still isolate the archimate@2 notation from `process@1`. The three
// `generic@2` rows were not rewritten.
const digestFile = fileURLToPath(new URL("./profile-isolation.digests.json", import.meta.url));
const sha = (svg: string) => createHash("sha256").update(svg).digest("hex");
const processInput = (document: SemanticDocument) => ({
  document, registry: m3ProfileRegistry, bindings: shippedExecutorBindings,
  presentation: { contractPin: DIAGRAM_PRESENTATION_V2_CONTRACT_PIN, entities: {}, legends: {}, categoryTokens: [] },
  measureLines: cardLineMeasurer(), collapsed: [] as never[], targetWidth: 1280,
});
const cases: Readonly<Record<string, () => string>> = {
  "generic@2 owner vue-globale": () => renderSceneSvg(ownerInput("vue-globale", false) as never, { title: "t" }).svg,
  "generic@2 owner vue-globale folded 390": () => renderSceneSvg({ ...ownerInput("vue-globale", true), targetWidth: 390 } as never, { title: "t" }).svg,
  "generic@2 h-cond architecture": () => renderSceneSvg(hCondInput("architecture", false) as never, { title: "t" }).svg,
  "process@1 stage fixture 6": () => renderSceneSvg(processInput(processStageFixture6()) as never, { title: "t" }).svg,
  "process@1 stage fixture 14": () => renderSceneSvg(processInput(processStageFixture14()) as never, { title: "t" }).svg,
};

describe("generic@2 and process@1 are unchanged by the archimate@2 notation", () => {
  const digests = Object.fromEntries(Object.entries(cases).map(([name, draw]) => [name, sha(draw())]));
  if (process.env.PROFILE_ISOLATION_WRITE === "1") writeFileSync(digestFile, JSON.stringify(digests, null, 1) + "\n");
  const expected = existsSync(digestFile) ? (JSON.parse(readFileSync(digestFile, "utf8")) as Record<string, string>) : {};
  it.each(Object.keys(cases))("%s renders the SVG of main", (name) => {
    expect(digests[name]).toBe(expected[name]);
  });
});

describe("mixed-profile documents", () => {
  // A document may list several profiles (each entity names its own). A relation cannot join entities of
  // two profiles without an admitted semantic join, so a mixed document keeps its archimate@2 elements
  // apart from the generic ones: here one archimate@2 element beside the generic owner fixture.
  const ID = "entity:arch-actor";
  const mixed = () => {
    const input = ownerInput("vue-globale", false) as unknown as { document: SemanticDocument; presentation: { entities: Record<string, unknown> }; hints: { rootOrder: string[] } } & Record<string, unknown>;
    const entities = { ...input.document.entities, [ID]: {
      id: ID, profile: ARCHIMATE2_PROFILE_ID, type: "business-actor", attributes: { name: text("Client"), layer: enumeration("business") },
    } };
    return { ...input,
      presentation: { ...input.presentation, entities: { ...input.presentation.entities, "occurrence:e.arch-actor": { form: "card", text: { title: "Client", kicker: "Acteur metier" } } } },
      hints: { ...input.hints, rootOrder: [...input.hints.rootOrder, ID] },
      document: { ...input.document, profileRefs: ["generic@2", ARCHIMATE2_PROFILE_ID], entities } as unknown as SemanticDocument };
  };
  const widthsOf = (nodes: readonly { entity: string; rect: { width: number } }[]) =>
    [...new Set(nodes.filter((node) => node.entity !== ID).map((node) => node.rect.width))].sort((a, b) => a - b);

  it("are valid documents", () => {
    const m = mixed();
    expect(m.document.profileRefs).toEqual(["generic@2", "archimate@2"]);
    expect(layoutScene(m as never).status).toBe("laid-out");
  });

  it("do not switch the document-wide geometry: only an archimate@2-only document does", () => {
    const m = mixed();
    expect(isArchimateDocument(m.document)).toBe(false);
    expect(withArchimateMetrics(m.document, undefined)).toBeUndefined();
    expect(withArchimateMetrics(m.document, { rowGapInline: 10 })).toEqual({ rowGapInline: 10 });
    const pure = { ...m.document, profileRefs: ["archimate@2"], entities: { [ID]: m.document.entities[ID as keyof SemanticDocument["entities"]]! }, relations: {} } as unknown as SemanticDocument;
    expect(isArchimateDocument(pure)).toBe(true);
  });

  it("keep the generic cards, the generic connectors and the display scale of the other profiles", () => {
    const m = mixed();
    const drawnMixed = renderSceneSvg(m as never, { title: "t" });
    const drawnBase = renderSceneSvg(ownerInput("vue-globale", false) as never, { title: "t" });
    expect(widthsOf(drawnMixed.scene.nodes)).toEqual(widthsOf(drawnBase.scene.nodes));
    const scale = (svg: string) => Number(/data-display-scale="([\d.]+)"/.exec(svg)![1]);
    // the archimate@2 display cap (0.8) and floor apply to an archimate view only
    expect(drawnBase.svg).not.toContain("data-archimate-relation");
    expect(drawnMixed.svg).not.toContain("data-archimate-relation");
    expect(scale(drawnMixed.svg)).toBeCloseTo(scale(drawnBase.svg), 1);
    // only the archimate@2 element is a Sparx card: 260 x 146.25, drawn by the archimate painter
    expect(drawnMixed.svg.match(/data-archimate-type=/g)).toHaveLength(1);
    expect(drawnMixed.svg).toContain(`data-archimate-card="260x146.25"`);
    expect(drawnMixed.scene.nodes.find((node) => node.entity === ID)?.rect).toMatchObject({ width: 260, height: 146.25 });
    // the generic cards keep their own painter
    expect(drawnMixed.svg).toContain("data-diagram-icon");
  });
});
