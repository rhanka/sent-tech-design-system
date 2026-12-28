import { describe, expect, it } from "vitest";
import {
  ARCHIMATE2_PROFILE_ID,
  bindingRowFor,
  createDocument,
  DIAGRAM_PRESENTATION_V2_CONTRACT_PIN,
  documentRef,
  entityRef,
  enumeration,
  GENERIC_PROFILE_ID,
  lowerLayoutHintsV2,
  m3ProfileRegistry,
  occurrenceRef,
  PROCESS_PROFILE_ID,
  relationRef,
  SCOPED_CONSTRAINTS_ADAPTER,
  shippedExecutorBindings,
  text,
} from "@sentropic/diagram-core";
import {
  layoutScene,
  renderErdTable,
  renderProcessTable,
  shippedSceneBindings,
  shippedSceneRegistry,
  validateSceneDocument,
  type SceneDocument,
  type SceneLayoutInput,
  type ScenePresentation,
} from "../../src/focus-bridge.js";
import { renderErdTable as directRenderErdTable } from "../../src/presentation/erd.js";
import { renderSceneSvg } from "../../src/presentation/renderSceneSvg.js";
import {
  layoutScene as directLayoutScene,
  shippedSceneBindings as directShippedSceneBindings,
  shippedSceneRegistry as directShippedSceneRegistry,
  validateSceneDocument as directValidateSceneDocument,
} from "../../src/presentation/diagramSceneModel.js";
import { renderProcessTable as directRenderProcessTable } from "../../src/presentation/process.js";
import { createLayoutCache, layoutMeasured } from "../../src/index.js";
import { cardLineMeasurer } from "../../src/presentation/diagramCardModel.js";

function processFixture(): SceneDocument {
  const base = createDocument({
    documentId: documentRef("focus-bridge-process"),
    profileRefs: [PROCESS_PROFILE_ID],
  });
  return {
    ...base,
    entities: {
      "entity:intake": {
        id: entityRef("intake"),
        profile: PROCESS_PROFILE_ID,
        type: "step",
        attributes: { name: text("Intake"), kind: enumeration("start") },
      },
      "entity:review": {
        id: entityRef("review"),
        profile: PROCESS_PROFILE_ID,
        type: "step",
        attributes: { name: text("Review"), kind: enumeration("end") },
      },
    },
    relations: {
      "relation:intake.review": {
        id: relationRef("intake.review"),
        profile: PROCESS_PROFILE_ID,
        type: "transition",
        endpoints: [
          { role: "source", target: entityRef("intake") },
          { role: "target", target: entityRef("review") },
        ],
        attributes: { label: text("Submit") },
      },
    },
  };
}

function genericFixture(): { document: SceneDocument; presentation: ScenePresentation } {
  const base = createDocument({
    documentId: documentRef("focus-bridge-generic"),
    profileRefs: [GENERIC_PROFILE_ID],
  });
  return {
    document: {
      ...base,
      entities: {
        "entity:a": {
          id: entityRef("a"),
          profile: GENERIC_PROFILE_ID,
          type: "node",
          attributes: { name: text("Node A") },
        },
        "entity:b": {
          id: entityRef("b"),
          profile: GENERIC_PROFILE_ID,
          type: "node",
          attributes: { name: text("Node B") },
        },
      },
      relations: {
        "relation:a.b": {
          id: relationRef("a.b"),
          profile: GENERIC_PROFILE_ID,
          type: "link",
          endpoints: [
            { role: "source", target: entityRef("a") },
            { role: "target", target: entityRef("b") },
          ],
          attributes: { label: text("Calls") },
        },
      },
    },
    presentation: {
      contractPin: DIAGRAM_PRESENTATION_V2_CONTRACT_PIN,
      entities: {
        [occurrenceRef("e.a")]: { form: "card", text: { title: "Node A" } },
        [occurrenceRef("e.b")]: { form: "card", text: { title: "Node B" } },
      },
      legends: {},
      categoryTokens: [],
    },
  };
}

const emptyPresentation: ScenePresentation = {
  contractPin: DIAGRAM_PRESENTATION_V2_CONTRACT_PIN,
  entities: {},
  legends: {},
  categoryTokens: [],
};

describe("@sentropic/diagram-canvas/focus-bridge", () => {
  it("re-exports the exact existing in-package functions and registry/bindings without DOM", () => {
    expect(typeof (globalThis as { document?: unknown }).document).toBe("undefined");
    expect(typeof (globalThis as { window?: unknown }).window).toBe("undefined");
    expect(validateSceneDocument).toBe(directValidateSceneDocument);
    expect(layoutScene).toBe(directLayoutScene);
    expect(renderProcessTable).toBe(directRenderProcessTable);
    expect(shippedSceneRegistry).toBe(directShippedSceneRegistry);
    expect(shippedSceneBindings).toBe(directShippedSceneBindings);
  });

  it("matches in-package outputs byte for byte on a process@1 fixture with no DOM access", () => {
    const doc = processFixture();
    const invalidDoc: SceneDocument = {
      ...doc,
      relations: {
        ...doc.relations,
        "relation:intake.missing": {
          id: relationRef("intake.missing"),
          profile: PROCESS_PROFILE_ID,
          type: "transition",
          endpoints: [
            { role: "source", target: entityRef("intake") },
            { role: "target", target: entityRef("missing") },
          ],
          attributes: {},
        },
      },
    };
    const input: SceneLayoutInput = {
      document: doc,
      registry: shippedSceneRegistry,
      bindings: shippedSceneBindings,
      presentation: emptyPresentation,
      measureLines: cardLineMeasurer(),
      collapsed: [],
      targetWidth: 640,
    };

    const trap = new Proxy(
      {},
      {
        get: () => {
          throw new Error("DOM global accessed by focus-bridge");
        },
      },
    );
    const globals = globalThis as unknown as Record<string, unknown>;
    globals["document"] = trap;
    globals["window"] = trap;
    try {
      expect(JSON.stringify(validateSceneDocument(doc))).toBe(
        JSON.stringify(directValidateSceneDocument(doc)),
      );
      expect(validateSceneDocument(doc)).toEqual([]);
      expect(
        JSON.stringify(
          validateSceneDocument(invalidDoc, {
            registry: shippedSceneRegistry,
            bindings: shippedSceneBindings,
          }),
        ),
      ).toBe(
        JSON.stringify(
          directValidateSceneDocument(invalidDoc, {
            registry: directShippedSceneRegistry,
            bindings: directShippedSceneBindings,
          }),
        ),
      );

      const bridgeLayout = layoutScene(input);
      const directLayout = directLayoutScene(input);
      expect(bridgeLayout.status).toBe("laid-out");
      expect(JSON.stringify(bridgeLayout)).toBe(JSON.stringify(directLayout));

      const bridgeTable = renderProcessTable(doc);
      const directTable = directRenderProcessTable(doc);
      expect(bridgeTable).toBe(directTable);
      expect(bridgeTable).toContain("Intake");
      expect(bridgeTable).toContain("Review");
      expect(bridgeTable).toContain("Submit");
    } finally {
      delete globals["document"];
      delete globals["window"];
    }
  });

  it("matches in-package outputs byte for byte on a generic@1 fixture", () => {
    const { document: doc, presentation } = genericFixture();
    const invalidDoc: SceneDocument = {
      ...doc,
      relations: {
        ...doc.relations,
        "relation:a.missing": {
          id: relationRef("a.missing"),
          profile: GENERIC_PROFILE_ID,
          type: "link",
          endpoints: [
            { role: "source", target: entityRef("a") },
            { role: "target", target: entityRef("missing") },
          ],
          attributes: {},
        },
      },
    };
    const input: SceneLayoutInput = {
      document: doc,
      registry: m3ProfileRegistry,
      bindings: shippedExecutorBindings,
      presentation,
      measureLines: cardLineMeasurer(),
      collapsed: [],
    };

    expect(
      JSON.stringify(
        validateSceneDocument(doc, {
          registry: m3ProfileRegistry,
          bindings: shippedExecutorBindings,
        }),
      ),
    ).toBe(
      JSON.stringify(
        directValidateSceneDocument(doc, {
          registry: m3ProfileRegistry,
          bindings: shippedExecutorBindings,
        }),
      ),
    );
    expect(
      validateSceneDocument(doc, {
        registry: m3ProfileRegistry,
        bindings: shippedExecutorBindings,
      }),
    ).toEqual([]);

    expect(
      JSON.stringify(
        validateSceneDocument(invalidDoc, {
          registry: m3ProfileRegistry,
          bindings: shippedExecutorBindings,
        }),
      ),
    ).toBe(
      JSON.stringify(
        directValidateSceneDocument(invalidDoc, {
          registry: m3ProfileRegistry,
          bindings: shippedExecutorBindings,
        }),
      ),
    );

    const bridgeLayout = layoutScene(input);
    const directLayout = directLayoutScene(input);
    expect(bridgeLayout.status).toBe("laid-out");
    expect(JSON.stringify(bridgeLayout)).toBe(JSON.stringify(directLayout));

    const bridgeTable = renderProcessTable(doc);
    const directTable = directRenderProcessTable(doc);
    expect(bridgeTable).toBe(directTable);
    expect(bridgeTable).toContain('<details class="st-diagramProcessTable">');
    expect(renderErdTable).toBe(directRenderErdTable);
  });

  it("lays out and renders an archimate@2 scene with grouping containment, v2 align center, r7 connectors, and ds-layout-hints@2", () => {
    const base = createDocument({
      documentId: documentRef("focus-bridge-archimate"),
      profileRefs: [ARCHIMATE2_PROFILE_ID],
    });
    const doc: SceneDocument = {
      ...base,
      entities: {
        "entity:grp": {
          id: entityRef("grp"),
          profile: ARCHIMATE2_PROFILE_ID,
          type: "grouping",
          attributes: { name: text("Platform"), aspect: enumeration("composite") },
        },
        "entity:api": {
          id: entityRef("api"),
          profile: ARCHIMATE2_PROFILE_ID,
          type: "application-component",
          attributes: { name: text("API Gateway"), layer: enumeration("application"), aspect: enumeration("active") },
        },
        "entity:svc": {
          id: entityRef("svc"),
          profile: ARCHIMATE2_PROFILE_ID,
          type: "application-service",
          attributes: { name: text("Auth Service"), layer: enumeration("application"), aspect: enumeration("behaviour") },
        },
        "entity:db": {
          id: entityRef("db"),
          profile: ARCHIMATE2_PROFILE_ID,
          type: "data-object",
          attributes: { name: text("Token Store"), layer: enumeration("application"), aspect: enumeration("passive") },
        },
      },
      relations: {
        "relation:grp.api": {
          id: relationRef("grp.api"),
          profile: ARCHIMATE2_PROFILE_ID,
          type: "groupingContainment",
          endpoints: [
            { role: "parent", target: entityRef("grp") },
            { role: "child", target: entityRef("api") },
          ],
          attributes: {},
        },
        "relation:api.svc": {
          id: relationRef("api.svc"),
          profile: ARCHIMATE2_PROFILE_ID,
          type: "serving",
          endpoints: [
            { role: "source", target: entityRef("api") },
            { role: "target", target: entityRef("svc") },
          ],
          attributes: {},
        },
        "relation:svc.db": {
          id: relationRef("svc.db"),
          profile: ARCHIMATE2_PROFILE_ID,
          type: "access",
          endpoints: [
            { role: "source", target: entityRef("svc") },
            { role: "target", target: entityRef("db") },
          ],
          attributes: { accessMode: enumeration("read-write") },
        },
      },
    };
    expect(validateSceneDocument(doc)).toEqual([]);
    const presentation: ScenePresentation = {
      contractPin: DIAGRAM_PRESENTATION_V2_CONTRACT_PIN,
      entities: {
        [occurrenceRef("e.grp")]: { form: "container", anatomy: "v2", align: "center", text: { title: "Platform" } },
        [occurrenceRef("e.api")]: { form: "card", anatomy: "v2", align: "center", text: { title: "API Gateway" } },
        [occurrenceRef("e.svc")]: { form: "card", anatomy: "v2", align: "center", text: { title: "Auth Service" } },
        [occurrenceRef("e.db")]: { form: "card", anatomy: "v2", align: "center", text: { title: "Token Store" } },
      },
      relations: {
        "relation:api.svc": { strokeStyle: "solid", arrowhead: "arrow", emphasis: "emphasis" },
        "relation:svc.db": { strokeStyle: "dashed", arrowhead: "arrow" },
      },
      legends: {},
      categoryTokens: [],
    };
    const hints = lowerLayoutHintsV2({
      vocabulary: "ds-layout-hints@2",
      mode: "stage-columns",
      grids: {
        root: {
          stage_columns: ["ingress", "core", "data"],
          transverse_bands: [{ id: "main", items: [entityRef("grp"), entityRef("svc"), entityRef("db")] }],
          cells: {
            [entityRef("grp")]: { column: "ingress" },
            [entityRef("svc")]: { column: "core" },
            [entityRef("db")]: { column: "data" },
          },
        },
      },
    });
    const input: SceneLayoutInput = {
      document: doc,
      registry: shippedSceneRegistry,
      bindings: shippedSceneBindings,
      presentation,
      hints,
      measureLines: cardLineMeasurer(),
      cache: createLayoutCache(),
      collapsed: [],
    };
    const rendered = renderSceneSvg(input);
    expect(rendered.scene.r7Connectors).toBe(true);
    expect(rendered.scene.edges).toHaveLength(2);
    // ArchiMate arrows already carry their own meaning. A dashed access
    // relationship must never be described as a proposed Atlas link.
    expect(rendered.scene.edges.map(edge => edge.archimate?.type).sort()).toEqual(["access", "serving"]);
    expect(rendered.scene.linkLegend).toBeUndefined();
    expect(rendered.svg).toContain('data-connector-mode="r7"');
    expect(rendered.svg).not.toContain('data-scene-legend=""');
    expect(rendered.svg).not.toContain("Proposed link");
    expect(rendered.svg).toContain('text-anchor="middle"');
    // Explicit auto must not reuse the unrequested legend's cached layout.
    const requested = renderSceneSvg({ ...input, legend: "auto" });
    expect(requested.scene.linkLegend?.entries.map(row => row.label)).toEqual(["Access", "Serving"]);
    expect(requested.svg).not.toContain("Proposed link");
    const french = renderSceneSvg({ ...input, legend: "bottom", legendTitle: "Legend", hostLocale: "fr-CA" });
    expect(french.scene.linkLegend?.anchor).toBe("bottom");
    expect(french.scene.linkLegend?.entries.map(row => row.label)).toEqual(["accès", "service"]);
    expect(renderSceneSvg({ ...input, legend: "none" }).scene.linkLegend).toBeUndefined();
    expect(renderSceneSvg(input).scene.linkLegend).toBeUndefined();
    const folded = layoutScene({
      document: doc,
      registry: shippedSceneRegistry,
      bindings: shippedSceneBindings,
      presentation,
      hints,
      measureLines: cardLineMeasurer(),
      collapsed: [occurrenceRef("e.grp")],
    });
    expect(folded.status).toBe("laid-out");
  });

  it("preserves generic@1 refusal wording and link-base-type drawing for non-archimate profiles (P2-1)", () => {
    const baseGeneric = genericFixture();

    // P2-1a: generic@1 unsupported relation message keeps exact wording
    const badRelDoc: SceneDocument = {
      ...baseGeneric.document,
      relations: {
        "relation:assoc": {
          id: relationRef("assoc"),
          profile: GENERIC_PROFILE_ID,
          type: "association",
          endpoints: [
            { role: "member", target: entityRef("a") },
            { role: "member", target: entityRef("b") },
          ],
          attributes: {},
        },
      },
    };
    const badRelResult = layoutScene({
      document: badRelDoc,
      registry: m3ProfileRegistry,
      bindings: shippedExecutorBindings,
      presentation: baseGeneric.presentation,
      measureLines: cardLineMeasurer(),
      collapsed: [],
    });
    expect(badRelResult.status).toBe("refused");
    if (badRelResult.status === "refused") {
      expect(badRelResult.refusals[0]?.message).toBe(
        "the layout engine lays out link and contains relations; relation:assoc is generic@1 association",
      );
    }

    // P2-1c: isMeasuredDrawnRelation recognizes baseType === "link" regardless of profile id
    const customProfile = {
      id: "custom@1",
      name: "custom",
      version: 1,
      completeness: "complete",
      entityTypes: [
        { id: "node", label: "Node", attributes: [{ name: "name", kind: "text" }] },
      ],
      portTypes: [],
      relationTypes: [
        {
          id: "link",
          label: "Link",
          direction: "directed",
          roles: [
            { role: "source", cardinality: { min: 1, max: 1 }, targets: ["entity"] },
            { role: "target", cardinality: { min: 1, max: 1 }, targets: ["entity"] },
          ],
          attributes: [{ name: "label", kind: "text" }],
        },
      ],
      constraints: [],
      limits: { maxEntities: 100, maxRelations: 100, maxEndpointsPerRelation: 2 },
      notes: [],
    };
    const customRegistry: SceneLayoutInput["registry"] = {
      get: (id) => (id === ("custom@1" as never) ? customProfile : shippedSceneRegistry.get(id)) as ReturnType<typeof shippedSceneRegistry.get>,
      has: (id) => id === ("custom@1" as never) || shippedSceneRegistry.has(id),
      list: () => ["custom@1" as const, ...shippedSceneRegistry.list()],
    };
    const customDoc: SceneDocument = {
      ...baseGeneric.document,
      profileRefs: ["custom@1" as never],
      entities: {
        "entity:a": { id: entityRef("a"), profile: "custom@1" as never, type: "node", attributes: { name: text("Node A") } },
        "entity:b": { id: entityRef("b"), profile: "custom@1" as never, type: "node", attributes: { name: text("Node B") } },
      },
      relations: {
        "relation:a.b": {
          id: relationRef("a.b"),
          profile: "custom@1" as never,
          type: "link",
          endpoints: [
            { role: "source", target: entityRef("a") },
            { role: "target", target: entityRef("b") },
          ],
          attributes: { label: text("Calls") },
        },
      },
    };
    const customBindings = {
      schemaVersion: "1" as const,
      rows: [
        bindingRowFor(customProfile as never, SCOPED_CONSTRAINTS_ADAPTER),
      ],
    };
    const customResult = layoutMeasured(customDoc, {
      registry: customRegistry,
      bindings: customBindings,
      presentation: baseGeneric.presentation,
      measureText: (value) => ({ width: value.length * 8, height: 16 }),
      measureLines: cardLineMeasurer(),
      targetWidth: 1440,
    });
    expect(customResult.status).toBe("refused");
    if (customResult.status === "refused") {
      expect(customResult.refusals).toContainEqual(
        expect.objectContaining({ code: "entity-profile-unsupported", path: "relations.relation:a.b.profile" }),
      );
    }
  });
});
