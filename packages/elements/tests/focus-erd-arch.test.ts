// @vitest-environment jsdom
import { tick } from "svelte";
import { describe, expect, it } from "vitest";
import { baseDigest, canonicalJson } from "@sentropic/focus/editing";
import {
  shippedSceneBindings,
  shippedSceneRegistry,
  validateSceneDocument,
  type SceneDocument,
} from "@sentropic/diagram-canvas/focus-bridge";
import { mountDossier } from "../src/element/dom/dossier-mount.js";
import { prepareDossierDiagram } from "../src/focus-diagrams/diagram-layout.js";
import {
  DossierDiagramError,
  LAYOUT_HINTS_EXTENSION_NAMESPACE,
  PRESENTATION_EXTENSION_NAMESPACE,
  readDossierScene,
  resolveDossierScene,
} from "../src/focus-diagrams/diagram-source.js";
import { buildDossierViews } from "../src/focus-diagrams/dossier-views.js";
import decision from "./fixtures/focus-artifact/decision-v1.json";

function fnv1a64(content: string): string {
  const bytes = new TextEncoder().encode(content);
  let hash = 0xcbf2_9ce4_8422_2325n;
  const prime = 0x0000_0100_0000_01b3n;
  const mask = 0xffff_ffff_ffff_ffffn;
  for (const byte of bytes) {
    hash = ((hash ^ BigInt(byte)) * prime) & mask;
  }
  return `fnv1a64:${hash.toString(16).padStart(16, "0")}`;
}

function makeExt(namespace: string, payload: unknown) {
  const source = JSON.stringify(payload);
  return {
    namespace,
    schemaVersion: "2",
    scope: { kind: "document" },
    validation: "validated",
    contentHash: fnv1a64(source),
    source,
  };
}

const kit = { name: "test-kit", files: [{ path: "index.html", size: 10 }] };

function makeDiagramSection(id: string, source: string, extra: Record<string, unknown> = {}) {
  return {
    kind: "diagram" as const,
    id,
    targetRef: "decision-short2",
    alt: `Diagram ${id}`,
    syntax: "mermaid" as const,
    source,
    ...extra,
  };
}

function makeDocWithSection(section: ReturnType<typeof makeDiagramSection>) {
  return {
    ...decision,
    sections: [...decision.sections.filter((s) => s.kind !== "diagram"), section],
  };
}

describe("Focus erd@1 lowering, validation bridge, and table fallback (L2a)", () => {
  it("lowers Mermaid erDiagram with PK/FK rows, crow's-foot cardinalities, and parallel relation:<from>.<to> (.2/.3) ids", () => {
    const source = [
      "erDiagram",
      "%% Comment line ignored",
      "customer {",
      "  uuid id PK",
      "  string email",
      "}",
      "order {",
      "  uuid id PK",
      "  uuid customer_id FK",
      '  uuid reviewer_id FK "-> customer.id"',
      "  string? notes",
      "}",
      'customer ||--o{ order : "places"',
      'customer |o--|{ order : "reviews"',
      'customer }o..|| order : "audits"',
    ].join("\n");

    const lowered = resolveDossierScene(makeDiagramSection("erd-1", source) as never) as unknown as SceneDocument;
    expect(lowered.profileRefs).toEqual(["erd@1"]);
    expect(Object.keys(lowered.entities).sort()).toEqual(["entity:customer", "entity:order"]);
    expect(Object.keys(lowered.relations).sort()).toEqual([
      "relation:customer.order",
      "relation:customer.order.2",
      "relation:customer.order.3",
    ]);
    expect(validateSceneDocument(lowered, { registry: shippedSceneRegistry, bindings: shippedSceneBindings })).toEqual([]);
    expect(lowered.ports["port:order.customer_id"]?.attributes["fk"]).toEqual({ kind: "reference", value: "port:customer.id" });
    expect(lowered.ports["port:order.reviewer_id"]?.attributes["fk"]).toEqual({ kind: "reference", value: "port:customer.id" });
    expect(lowered.ports["port:order.notes"]?.attributes["nullable"]).toEqual({ kind: "boolean", value: true });
    expect(lowered.relations["relation:customer.order"]?.attributes["fromCardinality"]).toEqual({ kind: "enum", value: "1" });
    expect(lowered.relations["relation:customer.order"]?.attributes["toCardinality"]).toEqual({ kind: "enum", value: "0..n" });
    expect(lowered.relations["relation:customer.order.2"]?.attributes["fromCardinality"]).toEqual({ kind: "enum", value: "0..1" });
    expect(lowered.relations["relation:customer.order.2"]?.attributes["toCardinality"]).toEqual({ kind: "enum", value: "1..n" });
    expect(lowered.relations["relation:customer.order.3"]?.attributes["fromCardinality"]).toEqual({ kind: "enum", value: "0..n" });
    expect(lowered.relations["relation:customer.order.3"]?.attributes["toCardinality"]).toEqual({ kind: "enum", value: "1" });
    expect(readDossierScene("erd-1", lowered)).toEqual(lowered);
  });

  it("refuses malformed erDiagram lines, missing PK, dangling FK, and disallowed extensions on erd@1", () => {
    const badMissingPk = [
      "erDiagram",
      "customer {",
      "  string email",
      "}",
    ].join("\n");
    expect(() => resolveDossierScene(makeDiagramSection("bad-pk", badMissingPk) as never)).toThrow(
      expect.objectContaining({ sectionId: "bad-pk", code: "diagram-source-unsupported" }),
    );

    const badDangling = [
      "erDiagram",
      "order {",
      "  uuid id PK",
      "  uuid ghost_id FK",
      "}",
      'ghost ||--o{ order : "owns"',
    ].join("\n");
    expect(() => resolveDossierScene(makeDiagramSection("bad-target", badDangling) as never)).toThrow(
      expect.objectContaining({ sectionId: "bad-target", code: "diagram-source-unsupported" }),
    );

    const badSyntax = "erDiagram\nnot a valid erd line";
    expect(() => resolveDossierScene(makeDiagramSection("bad-line", badSyntax) as never)).toThrowError(DossierDiagramError);

    const valid = resolveDossierScene(
      makeDiagramSection("erd-ok", "erDiagram\nuser {\n uuid id PK\n}\npost {\n uuid id PK\n uuid user_id FK\n}\nuser ||--o{ post : writes") as never,
    );
    const withExtension = {
      ...structuredClone(valid),
      extensions: [{
        namespace: "sentropic:process-flow",
        schemaVersion: "1",
        scope: { kind: "document" },
        validation: "validated",
        contentHash: "fnv1a64:0000000000000000",
        source: "{}",
      }],
    };
    expect(() => readDossierScene("erd-ext", withExtension)).toThrow(
      expect.objectContaining({ sectionId: "erd-ext", code: "diagram-source-unsupported" }),
    );
  });

  it("renders a multi-entity ERD with PK/FK rows, crow's-foot markers, and collapsible accessible table in mountDossier", () => {
    const source = [
      "erDiagram",
      "account {",
      "  uuid id PK",
      "  string name",
      "}",
      "workspace {",
      "  uuid id PK",
      "  uuid account_id FK",
      "  string slug",
      "}",
      "member {",
      "  uuid id PK",
      "  uuid workspace_id FK",
      "  string role",
      "}",
      'account ||--o{ workspace : "owns"',
      'workspace ||--|{ member : "contains"',
    ].join("\n");

    const doc = makeDocWithSection(makeDiagramSection("erd-multi", source));
    const views = buildDossierViews(doc, kit)!;
    expect(views.diagrams["erd-multi"]?.scene.profileRefs).toEqual(["erd@1"]);

    const manifest = {
      contract: "focus-dossier/1",
      document: { digest: baseDigest(doc) },
      renderer: { digest: baseDigest(kit) },
      derived: [{
        path: "views.json",
        mimeType: "application/json",
        digest: baseDigest(views),
        bytes: new TextEncoder().encode(canonicalJson(views)).length,
      }],
    };

    const host = document.body.appendChild(document.createElement("main"));
    const mounted = mountDossier(host);
    try {
      mounted.render(doc, { views, manifest });
      const figure = host.querySelector('[data-anchor-id="erd-multi"]')!;
      const svg = figure.querySelector(".st-diagramSceneFigure-world")!;
      expect(svg.querySelectorAll("[data-erd-field]")).toHaveLength(8);
      expect(svg.querySelectorAll("[data-erd-marker]")).toHaveLength(4);
      expect(figure.querySelectorAll(".st-diagramErd-toggle[aria-expanded]")).toHaveLength(3);
      const details = figure.querySelector("details.st-diagramErdTable");
      expect(details).not.toBeNull();
      expect(details?.querySelector("summary")?.closest("[data-review-passthrough]")).not.toBeNull();
      expect(details?.querySelectorAll("[data-erd-table-field]")).toHaveLength(8);
      expect(details?.querySelectorAll("[data-erd-table-relation]")).toHaveLength(2);
    } finally {
      mounted.destroy();
      host.remove();
    }
  }, 15_000);
});

describe("Focus generic@2, archimate@2, opt-in diagram-presentation@2, and ds-layout-hints@2 (L2b)", () => {
  it("renders generic@2 with opt-in diagram-presentation@2 (compact v2, align center, r7 connectors, auto link legend) and ds-layout-hints@2", () => {
    const presPayload = {
      anatomy: "v2",
      align: "center",
      entities: {
        "entity:edge": { text: { kicker: "Ingress", body: "Routes traffic" } },
        "entity:svc": { text: { kicker: "Service", body: "Processes requests" } },
        "entity:store": { text: { kicker: "Storage", body: "Keeps records" } },
      },
      relations: {
        "relation:edge.api.svc": { strokeStyle: "solid", arrowhead: "arrow", emphasis: "emphasis" },
        "relation:edge.svc.store": { strokeStyle: "dashed", arrowhead: "arrow" },
      },
      legend: "right",
      legendTitle: "Links",
    };
    const hintsPayload = {
      vocabulary: "ds-layout-hints@2",
      mode: "stage-columns",
      grids: {
        root: {
          stage_columns: ["edge", "core", "data"],
          transverse_bands: [{ id: "main", items: ["entity:edge", "entity:svc", "entity:store"] }],
          cells: {
            "entity:edge": { column: "edge" },
            "entity:svc": { column: "core" },
            "entity:store": { column: "data" },
          },
        },
      },
    };
    const generic2Scene = {
      documentId: "document:generic2-arch",
      schemaVersion: { major: 1, minor: 1 },
      revision: 0,
      profileRefs: ["generic@2"],
      typeDefinitions: {},
      ports: {},
      resources: {},
      extensions: [
        makeExt(PRESENTATION_EXTENSION_NAMESPACE, presPayload),
        makeExt(LAYOUT_HINTS_EXTENSION_NAMESPACE, hintsPayload),
      ],
      entities: {
        "entity:edge": { id: "entity:edge", profile: "generic@2", type: "node", attributes: { name: { kind: "text", value: "Edge Proxy" } } },
        "entity:svc": { id: "entity:svc", profile: "generic@2", type: "node", attributes: { name: { kind: "text", value: "Core API" } } },
        "entity:store": { id: "entity:store", profile: "generic@2", type: "node", attributes: { name: { kind: "text", value: "Ledger DB" } } },
      },
      relations: {
        "relation:edge.api.svc": {
          id: "relation:edge.api.svc",
          profile: "generic@2",
          type: "link",
          endpoints: [{ role: "source", target: "entity:edge" }, { role: "target", target: "entity:svc" }],
          attributes: { label: { kind: "text", value: "routes" } },
        },
        "relation:edge.svc.store": {
          id: "relation:edge.svc.store",
          profile: "generic@2",
          type: "link",
          endpoints: [{ role: "source", target: "entity:svc" }, { role: "target", target: "entity:store" }],
          attributes: { label: { kind: "text", value: "persists" } },
        },
      },
    };

    const checked = readDossierScene("arch-g2", generic2Scene);
    const prep = prepareDossierDiagram("arch-g2", "Generic v2 Architecture", checked);
    expect(prep.expanded.scene.r7Connectors).toBe(true);
    expect(prep.expanded.scene.linkLegend?.anchor).toBe("right");
    expect(prep.expanded.scene.nodes.every((n) => n.rect.width === 352 && n.rect.height === 154)).toBe(true);
    expect(prep.expanded.svg).toContain('data-connector-mode="r7"');
    expect(prep.expanded.svg).toContain('data-scene-legend=""');
    expect(prep.expanded.svg).toContain('data-legend-anchor="right"');
    expect(prep.expanded.svg).toContain('text-anchor="middle"');
    expect(prep.expanded.svg).toContain("Links");
  });

  it("accepts entity status existing|proposed and dashes only the proposed card, with the « Proposé » mark", () => {
    const scene = (entities: Record<string, unknown>) => ({
      documentId: "document:entity-status",
      schemaVersion: { major: 1, minor: 1 },
      revision: 0,
      profileRefs: ["generic@2"],
      typeDefinitions: {},
      ports: {},
      resources: {},
      extensions: [
        makeExt(PRESENTATION_EXTENSION_NAMESPACE, {
          anatomy: "v2",
          legend: "right",
          entities: {
            "entity:kept": { text: { kicker: "Existing", body: "Ships today" }, status: "existing" },
            ...entities,
          },
          relations: {
            "relation:kept.next": { strokeStyle: "solid", arrowhead: "arrow" },
            "relation:next.ext": { strokeStyle: "dashed", arrowhead: "arrow" },
          },
        }),
      ],
      entities: {
        "entity:kept": { id: "entity:kept", profile: "generic@2", type: "node", attributes: { name: { kind: "text", value: "Kept" } } },
        "entity:next": { id: "entity:next", profile: "generic@2", type: "node", attributes: { name: { kind: "text", value: "Next" } } },
        "entity:ext": { id: "entity:ext", profile: "generic@2", type: "node", attributes: { name: { kind: "text", value: "External" } } },
      },
      relations: {
        "relation:kept.next": { id: "relation:kept.next", profile: "generic@2", type: "link", endpoints: [{ role: "source", target: "entity:kept" }, { role: "target", target: "entity:next" }], attributes: { label: { kind: "text", value: "calls" } } },
        "relation:next.ext": { id: "relation:next.ext", profile: "generic@2", type: "link", endpoints: [{ role: "source", target: "entity:next" }, { role: "target", target: "entity:ext" }], attributes: { label: { kind: "text", value: "proposes" } } },
      },
    });
    const proposed = scene({
      "entity:next": { text: { kicker: "Next", body: "Planned" }, status: "proposed" },
      "entity:ext": { text: { kicker: "External", body: "Planned peer" }, status: "proposed" },
    });
    const prep = prepareDossierDiagram("entity-status", "Entity status", readDossierScene("entity-status", proposed));
    expect(prep.expanded.svg).toContain('data-legend-mark="proposed"');
    const cardSvg = (entity: string): string => {
      const start = prep.expanded.svg.indexOf(`data-entity="${entity}"`);
      expect(start, entity).toBeGreaterThan(-1);
      return prep.expanded.svg.slice(start, prep.expanded.svg.indexOf("</svg>", start));
    };
    for (const proposedEntity of ["entity:next", "entity:ext"]) {
      expect(cardSvg(proposedEntity), proposedEntity).toContain('data-proposed="true"');
      expect(cardSvg(proposedEntity), proposedEntity).toContain("stroke-dasharray");
    }
    // Explicit `existing` and an absent status stay solid.
    expect(cardSvg("entity:kept")).not.toContain("data-proposed");
    expect(cardSvg("entity:kept")).not.toContain("stroke-dasharray");
    // A proposed zone dashes its frame the same way.
    const zoneScene = scene({
      "entity:next": { text: { kicker: "Next", body: "Planned" } },
      "entity:ext": { form: "container", text: { kicker: "Group", title: "External", subtitle: "Proposed zone" }, status: "proposed" },
    });
    const zonePrep = prepareDossierDiagram("entity-status-zone", "Entity status zone", readDossierScene("entity-status-zone", zoneScene));
    expect(zonePrep.expanded.svg).toContain('data-entity="entity:ext"');
    expect(zonePrep.expanded.svg).toContain('var(--st-component-diagramZone-proposedDashArray, 4 5)');
    // Anything else than the two closed words is refused, not silently ignored.
    for (const bad of ["planned", "", true]) {
      const refusal = () => readDossierScene("entity-status-bad", scene({ "entity:next": { text: { kicker: "Next" }, status: bad } }));
      expect(refusal, String(bad)).toThrow(expect.objectContaining({
        code: "diagram-source-unsupported",
        message: expect.stringContaining("status on entity:next"),
      }));
    }
  });

  it.each([
    [undefined, "fr", []],
    ["right", "fr-CA", ["accès", "service"]],
    ["right", "en", ["Access", "Serving"]],
  ] as const)("renders an ArchiMate grouping with legend request %s in %s", async (legend, language, names) => {
    const presPayload = {
      anatomy: "v2",
      align: "center",
      ...(legend === undefined ? {} : { legend }),
      entities: {
        "entity:platform": { text: { kicker: "Group", subtitle: "Entry services" } },
        "occurrence:e.gw": { text: { kicker: "Component", body: "Receives traffic" } },
        "entity:svc": { text: { kicker: "Service", body: "Checks access" } },
        "entity:data": { text: { kicker: "Data", body: "Stores sessions" } },
      },
      relations: {
        "relation:gw.svc": { strokeStyle: "solid", arrowhead: "arrow", emphasis: "emphasis" },
        "relation:svc.data": { strokeStyle: "dotted", arrowhead: "arrow" },
      },
    };
    const hintsPayload = {
      vocabulary: "ds-layout-hints@2",
      mode: "stage-columns",
      grids: {
        root: {
          stage_columns: ["ingress", "service", "storage"],
          transverse_bands: [{ id: "tier", items: ["entity:platform", "entity:svc", "entity:data"] }],
          cells: {
            "entity:platform": { column: "ingress" },
            "entity:svc": { column: "service" },
            "entity:data": { column: "storage" },
          },
        },
      },
    };
    const archScene = {
      documentId: "document:archimate-dossier",
      schemaVersion: { major: 1, minor: 1 },
      revision: 0,
      profileRefs: ["archimate@2"],
      typeDefinitions: {},
      ports: {},
      resources: {},
      extensions: [
        makeExt(PRESENTATION_EXTENSION_NAMESPACE, presPayload),
        makeExt(LAYOUT_HINTS_EXTENSION_NAMESPACE, hintsPayload),
      ],
      entities: {
        "entity:platform": {
          id: "entity:platform",
          profile: "archimate@2",
          type: "grouping",
          attributes: { name: { kind: "text", value: "Platform" }, aspect: { kind: "enum", value: "composite" } },
        },
        "entity:gw": {
          id: "entity:gw",
          profile: "archimate@2",
          type: "application-component",
          attributes: { name: { kind: "text", value: "Gateway" }, layer: { kind: "enum", value: "application" }, aspect: { kind: "enum", value: "active" } },
        },
        "entity:svc": {
          id: "entity:svc",
          profile: "archimate@2",
          type: "application-service",
          attributes: { name: { kind: "text", value: "Auth API" }, layer: { kind: "enum", value: "application" }, aspect: { kind: "enum", value: "behaviour" } },
        },
        "entity:data": {
          id: "entity:data",
          profile: "archimate@2",
          type: "data-object",
          attributes: { name: { kind: "text", value: "Sessions" }, layer: { kind: "enum", value: "application" }, aspect: { kind: "enum", value: "passive" } },
        },
      },
      relations: {
        "relation:platform.gw": {
          id: "relation:platform.gw",
          profile: "archimate@2",
          type: "groupingContainment",
          endpoints: [{ role: "parent", target: "entity:platform" }, { role: "child", target: "entity:gw" }],
          attributes: {},
        },
        "relation:gw.svc": {
          id: "relation:gw.svc",
          profile: "archimate@2",
          type: "serving",
          endpoints: [{ role: "source", target: "entity:gw" }, { role: "target", target: "entity:svc" }],
          attributes: {},
        },
        "relation:svc.data": {
          id: "relation:svc.data",
          profile: "archimate@2",
          type: "access",
          endpoints: [{ role: "source", target: "entity:svc" }, { role: "target", target: "entity:data" }],
          attributes: { accessMode: { kind: "enum", value: "read-write" } },
        },
      },
    };

    const doc = makeDocWithSection(makeDiagramSection("arch-a2", "ignored", { scene: archScene }));
    const views = buildDossierViews(doc, kit)!;
    const manifest = {
      contract: "focus-dossier/1",
      document: { digest: baseDigest(doc) },
      renderer: { digest: baseDigest(kit) },
      derived: [{
        path: "views.json",
        mimeType: "application/json",
        digest: baseDigest(views),
        bytes: new TextEncoder().encode(canonicalJson(views)).length,
      }],
    };
    const host = document.body.appendChild(document.createElement("main"));
    host.lang = language;
    const mounted = mountDossier(host);
    try {
      mounted.render(doc, { views, manifest });
      const figure = host.querySelector('[data-anchor-id="arch-a2"]')!;
      const svg = () => figure.querySelector(".st-diagramSceneFigure-world")!;
      expect(svg().querySelectorAll('[data-scene-edge][data-connector-mode="r7"]')).toHaveLength(2);
      const legends = svg().querySelectorAll<HTMLElement>("[data-scene-legend]");
      expect(legends).toHaveLength(legend === undefined ? 0 : 1);
      if (legend !== undefined) expect(legends[0]?.dataset.legendAnchor).toBe("right");
      const printImage = figure.querySelector<HTMLImageElement>("img[data-st-diagram-print]")!;
      const printed = decodeURIComponent(printImage.src.split(",")[1]!);
      expect([...printed.matchAll(/data-scene-legend=""/g)]).toHaveLength(legend === undefined ? 0 : 1);
      if (legend !== undefined) expect(printed).toContain('data-legend-anchor="right"');
      for (const drawing of [svg(), new DOMParser().parseFromString(printed, "image/svg+xml")]) {
        const edges = drawing.querySelectorAll('[data-scene-edge][data-connector-mode="r7"]');
        expect(Array.from(edges, edge => edge.getAttribute("data-archimate-relation")).sort()).toEqual(["access", "serving"]);
        const rows = drawing.querySelectorAll("[data-scene-legend] [data-legend-style]");
        expect(Array.from(rows, row => row.textContent?.trim()).sort()).toEqual(names);
        expect(drawing.querySelector("[data-scene-legend]")?.textContent ?? "").not.toMatch(/Proposed link|Lien proposé/);
      }
      expect(svg().textContent).toContain("Gateway");
      const foldButton = figure.querySelector<HTMLButtonElement>('button[aria-expanded="true"]')!;
      expect(foldButton.getAttribute("aria-label")).toContain("Replier");
      foldButton.click();
      await tick();
      expect(figure.querySelector('button[aria-expanded="false"]')).not.toBeNull();
      expect(svg().textContent).not.toContain("Gateway");
    } finally {
      mounted.destroy();
      host.remove();
    }
  }, 15_000);

  it.each([
    ["node", undefined, "kicker"],
    ["node", { body: "Accepts requests" }, "kicker"],
    ["node", { kicker: "Service", body: " " }, "body"],
    ["node", { kicker: "Service", title: "   ", body: "Accepts requests" }, "title"],
    ["container", { subtitle: "Entry services" }, "kicker"],
    ["container", { kicker: "Group", body: "Wrong field" }, "subtitle"],
    ["container", { kicker: "Group", title: "   ", subtitle: "Entry services" }, "title"],
  ] as const)("refuses r7 %s text %j without %s", (type, text, missing) => {
    const scene = readDossierScene("incomplete-r7", {
      documentId: "document:incomplete-r7",
      schemaVersion: { major: 1, minor: 1 },
      revision: 0,
      profileRefs: ["generic@2"],
      typeDefinitions: {},
      entities: {
        "entity:incomplete": {
          id: "entity:incomplete", profile: "generic@2", type,
          attributes: { name: { kind: "text", value: "Incomplete" } },
        },
      },
      relations: {},
      ports: {},
      resources: {},
      extensions: [makeExt(PRESENTATION_EXTENSION_NAMESPACE, {
        anatomy: "v2",
        ...(text === undefined ? {} : { entities: { "entity:incomplete": { text } } }),
      })],
    });
    expect(() => prepareDossierDiagram("incomplete-r7", "Incomplete", scene)).toThrow(
      expect.objectContaining({
        sectionId: "incomplete-r7",
        code: "diagram-layout-refused",
        message: expect.stringMatching(new RegExp(`occurrence:e\\.incomplete.*${missing}`)),
      }),
    );
  });

  it("refuses extensions on generic@1, tampered hashes, invalid ds-layout-hints@2, and keeps the ecosystem presentation at v1 with R7 links", () => {
    const ecosystem = resolveDossierScene(makeDiagramSection("eco", "ecosystem:overview") as never) as unknown as SceneDocument;
    expect(ecosystem.profileRefs).toEqual(["generic@1"]);
    const ecoPrep = prepareDossierDiagram("eco", "Ecosystem", ecosystem);
    expect(ecoPrep.expanded.scene.r7Connectors).toBe(true);
    expect(ecoPrep.expanded.result.view.presentation.diagram?.contractPin.version).toBe("1");

    const generic1WithExt = {
      ...structuredClone(ecosystem),
      extensions: [makeExt(PRESENTATION_EXTENSION_NAMESPACE, { anatomy: "v2" })],
    };
    expect(() => readDossierScene("g1-ext", generic1WithExt)).toThrow(
      expect.objectContaining({ sectionId: "g1-ext", code: "diagram-source-unsupported" }),
    );

    const badHintsScene = {
      documentId: "document:bad-hints",
      schemaVersion: { major: 1, minor: 1 },
      revision: 0,
      profileRefs: ["generic@2"],
      typeDefinitions: {},
      ports: {},
      resources: {},
      extensions: [makeExt(LAYOUT_HINTS_EXTENSION_NAMESPACE, { vocabulary: "ds-layout-hints@2", mode: "stage-columns" })],
      entities: { "entity:a": { id: "entity:a", profile: "generic@2", type: "node", attributes: { name: { kind: "text", value: "A" } } } },
      relations: {},
    };
    expect(() => readDossierScene("bad-hints", badHintsScene)).toThrow(
      expect.objectContaining({ sectionId: "bad-hints", code: "diagram-source-unsupported" }),
    );
  });

  it("preserves generic@1 default refusal wording and gates dossier-page.css ERD tokens (P2-1)", async () => {
    const { readFileSync } = await import("node:fs");
    const { join } = await import("node:path");
    const badGeneric1 = {
      documentId: "document:bad-g1",
      schemaVersion: { major: 1, minor: 1 },
      revision: 0,
      profileRefs: ["generic@1"],
      typeDefinitions: {},
      ports: {},
      resources: {},
      extensions: [{ namespace: "sentropic:ds-layout-hints", schemaVersion: "2", scope: { kind: "document" }, validation: "validated", contentHash: "fnv1a64:0", source: "{}" }],
      entities: { "entity:a": { id: "entity:a", profile: "generic@1", type: "node", attributes: { name: { kind: "text", value: "A" } } } },
      relations: {},
    };
    expect(() => readDossierScene("bad-g1", badGeneric1)).toThrow(
      /expected generic@1, process@1 or dataflow@1 without views, geometry or layout hints/,
    );

    const pageCss = readFileSync(join(process.cwd(), "src/element/dom/dossier-page.css"), "utf8");
    expect(pageCss).not.toMatch(/\[data-st-dossier-page\][^{]*--st-component-diagramErd-/);
  });

  it("accepts canonical Mermaid erDiagram without attribute blocks and refuses composite PKs explicitly (P2-2)", () => {
    const canonicalNoAttrs = [
      "erDiagram",
      "CUSTOMER ||--o{ ORDER : places",
      "ORDER ||--|{ LINE_ITEM : contains",
    ].join("\n");
    const lowered = resolveDossierScene(makeDiagramSection("erd-no-attrs", canonicalNoAttrs) as never) as unknown as SceneDocument;
    expect(lowered.profileRefs).toEqual(["erd@1"]);
    expect(Object.keys(lowered.entities).sort()).toEqual(["entity:CUSTOMER", "entity:LINE_ITEM", "entity:ORDER"]);
    expect(Object.keys(lowered.relations).sort()).toEqual([
      "relation:CUSTOMER.ORDER",
      "relation:ORDER.LINE_ITEM",
    ]);
    expect(validateSceneDocument(lowered, { registry: shippedSceneRegistry, bindings: shippedSceneBindings })).toEqual([]);
    const prep = prepareDossierDiagram("erd-no-attrs", "Canonical ERD", lowered);
    expect(prep.expanded.svg).toContain("CUSTOMER");
    expect(prep.expanded.svg).toContain("LINE_ITEM");

    const compositePk = [
      "erDiagram",
      "customer {",
      "  uuid id PK",
      "}",
      "order_item {",
      "  uuid id PK",
      "  uuid customer_id PK, FK",
      "}",
      'customer ||--o{ order_item : "owns"',
    ].join("\n");
    expect(() => resolveDossierScene(makeDiagramSection("erd-composite-pk", compositePk) as never)).toThrow(
      /exactly one primary key/i,
    );
  });

  it("FK inference skips a 1-side candidate without a PK and picks the first candidate with a PK (P2-3)", async () => {
    const mod = await import("../src/focus-diagrams/diagram-source.js");
    const lowerErDiagram = (mod as unknown as {
      lowerErDiagram: (source: string, id: string) => SceneDocument;
    }).lowerErDiagram;
    const source = [
      "erDiagram",
      "note {",
      "  string body",
      "}",
      "customer {",
      "  uuid id PK",
      "}",
      "item {",
      "  uuid id PK",
      "  uuid owner_ref FK",
      "}",
      'note ||--o{ item : "annotates"',
      'customer ||--o{ item : "owns"',
    ].join("\n");
    const lowered = lowerErDiagram(source, "fk-pick");
    expect(lowered.ports["port:item.owner_ref"]?.attributes["fk"]).toEqual({
      kind: "reference",
      value: "port:customer.id",
    });
  });

  it("validates and forwards view-level palette in diagram-presentation@2 across legend swatches, cards, and zones", () => {
    const toneScene = {
      documentId: "document:focus-tone-palette",
      schemaVersion: { major: 1, minor: 1 },
      revision: 1,
      profileRefs: ["generic@2"],
      typeDefinitions: {},
      entities: {
        "entity:zone-a": { id: "entity:zone-a", profile: "generic@2", type: "container", attributes: { name: { kind: "text", value: "Zone A" }, category: { kind: "text", value: "compute" } } },
        "entity:node-a": { id: "entity:node-a", profile: "generic@2", type: "node", attributes: { name: { kind: "text", value: "Worker A" }, category: { kind: "text", value: "compute" } } },
        "entity:node-b": { id: "entity:node-b", profile: "generic@2", type: "node", attributes: { name: { kind: "text", value: "Broker B" }, category: { kind: "text", value: "routing" } } },
        "entity:legend": { id: "entity:legend", profile: "generic@2", type: "legend", attributes: { name: { kind: "text", value: "Légende" } } },
        "entity:key-a": { id: "entity:key-a", profile: "generic@2", type: "legend-key", attributes: { name: { kind: "text", value: "Compute" }, category: { kind: "text", value: "compute" } } },
        "entity:key-b": { id: "entity:key-b", profile: "generic@2", type: "legend-key", attributes: { name: { kind: "text", value: "Routing" }, category: { kind: "text", value: "routing" } } },
      },
      relations: {
        "relation:c.a": { id: "relation:c.a", profile: "generic@2", type: "contains", endpoints: [{ role: "parent", target: "entity:zone-a" }, { role: "child", target: "entity:node-a" }], attributes: {} },
        "relation:c.ka": { id: "relation:c.ka", profile: "generic@2", type: "contains", endpoints: [{ role: "parent", target: "entity:legend" }, { role: "child", target: "entity:key-a" }], attributes: {} },
        "relation:c.kb": { id: "relation:c.kb", profile: "generic@2", type: "contains", endpoints: [{ role: "parent", target: "entity:legend" }, { role: "child", target: "entity:key-b" }], attributes: {} },
        "relation:a.b": { id: "relation:a.b", profile: "generic@2", type: "link", endpoints: [{ role: "source", target: "entity:node-a" }, { role: "target", target: "entity:node-b" }], attributes: { label: { kind: "text", value: "emits" } } },
      },
      ports: {},
      resources: {},
      extensions: [
        makeExt(PRESENTATION_EXTENSION_NAMESPACE, {
          anatomy: "v2",
          categoryTokens: [
            { legendRef: "entity:legend", category: "compute", token: "accent.primary" },
            { legendRef: "entity:legend", category: "routing", token: "st-feedback-warning" },
          ],
          palette: { compute: "category5" },
          legends: { "occurrence:e.legend": { order: ["entity:key-a", "entity:key-b"] } },
          entities: {
            "occurrence:e.zone-a": { form: "container", anatomy: "v2", categoryRef: "entity:key-a", text: { title: "Zone A", kicker: "Group", subtitle: "Compute services" } },
            "occurrence:e.node-a": { form: "card", anatomy: "v2", categoryRef: "entity:key-a", text: { title: "Worker A", kicker: "Compute", body: "Runs jobs" } },
            "occurrence:e.node-b": { form: "card", anatomy: "v2", categoryRef: "entity:key-b", text: { title: "Broker B", kicker: "Routing", body: "Delivers messages" } },
            "occurrence:e.legend": { form: "legend", anatomy: "v2", text: { title: "Légende" } },
            "occurrence:e.key-a": { form: "legend-key", text: { title: "Compute" } },
            "occurrence:e.key-b": { form: "legend-key", text: { title: "Routing" } },
          },
        }),
      ],
    };

    const validated = readDossierScene("focus-tone", toneScene);
    const prepared = prepareDossierDiagram("focus-tone", "Tone Architecture", validated);
    expect(prepared.expanded.svg).toContain("var(--st-component-diagramTone-category5-accent");
    expect(prepared.expanded.svg).toContain("var(--st-component-diagramTone-category5-zoneSurface");
    expect(prepared.expanded.svg).toContain("var(--st-component-diagramTone-warning-accent");
    expect(prepared.expanded.svg).toContain("var(--st-semantic-data-category5");

    const invalidPaletteScene = {
      ...structuredClone(toneScene),
      extensions: [
        makeExt(PRESENTATION_EXTENSION_NAMESPACE, {
          anatomy: "v2",
          palette: { compute: 42 },
        }),
      ],
    };
    expect(() => readDossierScene("bad-palette", invalidPaletteScene)).toThrow(
      expect.objectContaining({ sectionId: "bad-palette", code: "diagram-source-unsupported" }),
    );
  });
});
