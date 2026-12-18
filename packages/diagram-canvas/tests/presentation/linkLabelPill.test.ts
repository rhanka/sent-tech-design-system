import {
  archimate2Profile, bindingRowFor, convertEngramErdScene, createDocument, createProfileRegistry,
  DIAGRAM_PRESENTATION_V2_CONTRACT_PIN, documentRef, entityRef, enumeration, relationRef, text,
  type Profile, type SemanticDocument,
} from "@sentropic/diagram-core";
import { describe, expect, it } from "vitest";
import { cardLineMeasurer } from "../../src/presentation/diagramCardModel.js";
import { resolveScene, sceneLabelPillStyle, shippedSceneBindings, shippedSceneRegistry } from "../../src/presentation/diagramSceneModel.js";
import { renderSceneSvg } from "../../src/presentation/renderSceneSvg.js";
import { loadErdFixture } from "../../test-support/erdFixtures.js";
import { r7ConnectorsFixture } from "../../test-support/r7ConnectorsFixture.js";
import { stateExampleDocument } from "../../test-support/stateExampleFixture.js";
import { branchingProcessDoc } from "../support/processScopeDoc.js";

const options = {
  registry: shippedSceneRegistry, bindings: shippedSceneBindings, collapsed: [],
  measureLines: cardLineMeasurer(), targetWidth: 1440,
  presentation: { contractPin: DIAGRAM_PRESENTATION_V2_CONTRACT_PIN, entities: {}, legends: {}, categoryTokens: [] },
};

function labelledPair(profile: "archimate@2" | "dataflow@1"): SemanticDocument {
  const sparx = profile === "archimate@2";
  const node = (name: string, kind: string) => ({
    id: entityRef(name), profile, type: sparx ? "business-process" : "node",
    attributes: { name: text(name), ...(sparx ? { layer: enumeration("business") } : { kind: enumeration(kind) }) },
  });
  return {
    ...createDocument({ documentId: documentRef("pill"), profileRefs: [profile] }),
    entities: { "entity:a": node("a", "source"), "entity:b": node("b", "sink") },
    relations: {
      "relation:ab": {
        id: relationRef("ab"), profile, type: sparx ? "triggering" : "flow",
        endpoints: [{ role: "source", target: entityRef("a") }, { role: "target", target: entityRef("b") }],
        attributes: { label: text("send"), ...(sparx ? {} : { kind: enumeration("stream") }) },
      },
    },
  };
}

function expectMatchingPills({ svg, scene }: ReturnType<typeof renderSceneSvg>) {
  expect(scene.labels.length).toBeGreaterThan(0);
  for (const label of scene.labels) {
    const edge = svg.split(`data-scene-edge="${label.occurrence}"`)[1]!.split("/>")[0]!;
    const pill = svg.split(`data-scene-label="${label.occurrence}"`)[1]!.split("/>")[0]!;
    expect(pill).toContain(' rx="');
    for (const key of ["stroke", "stroke-width", "vector-effect"]) {
      const attribute = new RegExp(` ${key}="([^"]+)"`);
      const value = attribute.exec(edge)?.[1];
      if (key !== "vector-effect") expect(value).toBeDefined();
      expect(attribute.exec(pill)?.[1], label.occurrence).toBe(value);
    }
    expect(label.pill?.stroke).toBe(/ stroke="([^"]+)"/.exec(edge)?.[1]);
    expect(label.pill?.width).toBe(Number(/ stroke-width="([^"]+)"/.exec(edge)?.[1]));
    expect(sceneLabelPillStyle(label, false)).toContain(`labelBorder:${label.pill!.stroke}`);
  }
}

describe("link-label outlines", () => {
  it("uses the Sparx shaft even when r7 metrics differ", () => {
    // The stock triggering relation has no label field. Declare it just for this painter fixture.
    const profile: Profile = { ...archimate2Profile, relationTypes: archimate2Profile.relationTypes.map(type =>
      type.id === "triggering" ? { ...type, attributes: [{ name: "label", kind: "text" }] } : type) };
    const rendered = renderSceneSvg({
      ...options, document: labelledPair("archimate@2"), registry: createProfileRegistry([profile]),
      bindings: { schemaVersion: "1", rows: [bindingRowFor(profile, "scoped-constraints@1")] },
      metrics: { linkRelatedStrokeWidth: 7 },
    });
    expect(rendered.svg).toContain('data-archimate-relation="triggering"');
    expectMatchingPills(rendered);
  });

  it.each([380, 1440])("matches ERD links and uses the theme surface at %i", targetWidth => {
    const input = { ...options, ...convertEngramErdScene(loadErdFixture("erd-core-4")), targetWidth };
    const rendered = renderSceneSvg(input);
    expectMatchingPills(rendered);
    for (const label of rendered.scene.labels) {
      const group = rendered.svg.split(`data-scene-label="${label.occurrence}"`)[1]!.split("/>")[0]!;
      expect(group).toContain('fill="var(--st-semantic-surface-default, #ffffff)"');
      expect(group).toContain('fill="var(--st-semantic-text-primary, #172033)"');
      expect(sceneLabelPillStyle(label, false)).toContain("labelSurface:var(--st-semantic-surface-default, #ffffff)");
    }
    // Older layouts supply role labels without the planned ERD line boxes.
    const { erdLabels: _planned, ...legacy } = rendered.result;
    const fallback = resolveScene(legacy, input);
    expect(fallback.labels.map(label => label.pill)).toEqual(rendered.scene.labels.map(label => label.pill));
  });

  it("keeps custom r7 widths and emphasis", () => {
    expectMatchingPills(renderSceneSvg({ ...options, ...r7ConnectorsFixture(), metrics: { linkStrokeWidth: 4, linkEmphasisStrokeWidth: 6 } }));
  });

  it.each([branchingProcessDoc(), stateExampleDocument(), labelledPair("dataflow@1")])(
    "follows the non-scaling shaft on $profileRefs", document => {
      expectMatchingPills(renderSceneSvg({ ...options, document }));
    },
  );
});
