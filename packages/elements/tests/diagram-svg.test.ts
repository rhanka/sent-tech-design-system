import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import type { SceneDocument } from "@sentropic/diagram-canvas/focus-bridge";
import { prepareDossierDiagram } from "../src/focus-diagrams/diagram-layout.js";
import {
  DossierDiagramError,
  LAYOUT_HINTS_EXTENSION_NAMESPACE,
  PRESENTATION_EXTENSION_NAMESPACE,
  lowerErDiagram,
  readDossierScene,
  resolveDossierScene,
} from "../src/focus-diagrams/diagram-source.js";
import { renderDossierDiagramSvg } from "../src/ports/diagram-svg.js";
import densePackageDependencies from "./fixtures/dense-package-dependencies.json";

const here = dirname(fileURLToPath(import.meta.url));
const ecosystem = JSON.parse(
  readFileSync(join(here, "..", "src", "focus-diagrams", "ecosystem.json"), "utf8"),
) as { readonly scenes: Record<string, { readonly title: string; readonly document: Record<string, unknown> }> };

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

function makeDocExt(namespace: string, payload: unknown) {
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

function parseSvgAttr(svg: string, name: string): string {
  const match = new RegExp(`\\b${name}="([^"]+)"`).exec(svg);
  if (match === null) throw new Error(`Missing SVG attribute ${name}`);
  return match[1]!;
}

function assertStandaloneSvg(svg: string, title: string): void {
  expect(svg.startsWith('<svg xmlns="http://www.w3.org/2000/svg"')).toBe(true);
  expect(svg.endsWith("</svg>")).toBe(true);
  expect(svg).toContain(`<title>${title}</title>`);
  expect(svg).toContain("<style>");
}

const generic1FoldScene = {
  documentId: "document:diagram-fold",
  schemaVersion: { major: 1, minor: 1 },
  revision: 0,
  profileRefs: ["generic@1"],
  typeDefinitions: {},
  ports: {},
  resources: {},
  extensions: [],
  entities: {
    "entity:group": {
      id: "entity:group",
      profile: "generic@1",
      type: "container",
      attributes: { name: { kind: "text", value: "Review team" } },
    },
    "entity:child": {
      id: "entity:child",
      profile: "generic@1",
      type: "node",
      attributes: { name: { kind: "text", value: "Editor" } },
    },
    "entity:outside": {
      id: "entity:outside",
      profile: "generic@1",
      type: "node",
      attributes: { name: { kind: "text", value: "Reader" } },
    },
  },
  relations: {
    "relation:membership": {
      id: "relation:membership",
      profile: "generic@1",
      type: "contains",
      attributes: {},
      endpoints: [
        { role: "parent", target: "entity:group" },
        { role: "child", target: "entity:child" },
      ],
    },
    "relation:delivery": {
      id: "relation:delivery",
      profile: "generic@1",
      type: "link",
      attributes: { label: { kind: "text", value: "shares draft" } },
      endpoints: [
        { role: "source", target: "entity:child" },
        { role: "target", target: "entity:outside" },
      ],
    },
  },
};

const generic2FoldScene = {
  documentId: "document:generic2-dossier",
  schemaVersion: { major: 1, minor: 1 },
  revision: 0,
  profileRefs: ["generic@2"],
  typeDefinitions: {},
  ports: {},
  resources: {},
  extensions: [
    makeDocExt(PRESENTATION_EXTENSION_NAMESPACE, {
      anatomy: "v2",
      align: "center",
      entities: {
        "entity:zone": { text: { kicker: "Group", subtitle: "Core services" } },
        "entity:api": { text: { kicker: "Service", body: "Receives requests" } },
        "entity:db": { text: { kicker: "Storage", body: "Keeps records" } },
      },
      relations: {
        "relation:api.db": { strokeStyle: "solid", arrowhead: "arrow", emphasis: "emphasis" },
      },
    }),
    makeDocExt(LAYOUT_HINTS_EXTENSION_NAMESPACE, {
      vocabulary: "ds-layout-hints@2",
      mode: "stage-columns",
      grids: {
        root: {
          stage_columns: ["ingress", "data"],
          transverse_bands: [{ id: "main", items: ["entity:zone", "entity:db"] }],
          cells: {
            "entity:zone": { column: "ingress" },
            "entity:db": { column: "data" },
          },
        },
      },
    }),
  ],
  entities: {
    "entity:zone": { id: "entity:zone", profile: "generic@2", type: "container", attributes: { name: { kind: "text", value: "Core Zone" } } },
    "entity:api": { id: "entity:api", profile: "generic@2", type: "node", attributes: { name: { kind: "text", value: "Gateway API" } } },
    "entity:db": { id: "entity:db", profile: "generic@2", type: "node", attributes: { name: { kind: "text", value: "Ledger DB" } } },
  },
  relations: {
    "relation:zone.api": {
      id: "relation:zone.api",
      profile: "generic@2",
      type: "contains",
      endpoints: [{ role: "parent", target: "entity:zone" }, { role: "child", target: "entity:api" }],
      attributes: {},
    },
    "relation:api.db": {
      id: "relation:api.db",
      profile: "generic@2",
      type: "link",
      endpoints: [{ role: "source", target: "entity:api" }, { role: "target", target: "entity:db" }],
      attributes: { label: { kind: "text", value: "queries" } },
    },
  },
};

const generic2FlatScene = {
  documentId: "document:generic2-arch",
  schemaVersion: { major: 1, minor: 1 },
  revision: 0,
  profileRefs: ["generic@2"],
  typeDefinitions: {},
  ports: {},
  resources: {},
  extensions: [
    makeDocExt(PRESENTATION_EXTENSION_NAMESPACE, {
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
    }),
    makeDocExt(LAYOUT_HINTS_EXTENSION_NAMESPACE, {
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
    }),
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

const archimateFoldScene = {
  documentId: "document:archimate-dossier",
  schemaVersion: { major: 1, minor: 1 },
  revision: 0,
  profileRefs: ["archimate@2"],
  typeDefinitions: {},
  ports: {},
  resources: {},
  extensions: [
    makeDocExt(PRESENTATION_EXTENSION_NAMESPACE, {
      anatomy: "v2",
      align: "center",
      entities: {
        "entity:platform": { text: { kicker: "Group", subtitle: "Entry services" } },
        "entity:gw": { text: { kicker: "Component", body: "Receives traffic" } },
        "entity:svc": { text: { kicker: "Service", body: "Checks access" } },
        "entity:data": { text: { kicker: "Data", body: "Stores sessions" } },
      },
      relations: {
        "relation:gw.svc": { strokeStyle: "solid", arrowhead: "arrow", emphasis: "emphasis" },
        "relation:svc.data": { strokeStyle: "dotted", arrowhead: "arrow" },
      },
    }),
    makeDocExt(LAYOUT_HINTS_EXTENSION_NAMESPACE, {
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
    }),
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

const archimateFlatScene = {
  documentId: "document:archimate-flat",
  schemaVersion: { major: 1, minor: 1 },
  revision: 0,
  profileRefs: ["archimate@2"],
  typeDefinitions: {},
  ports: {},
  resources: {},
  extensions: [
    makeDocExt(PRESENTATION_EXTENSION_NAMESPACE, {
      anatomy: "v2",
      align: "center",
      entities: {
        "entity:gw": { text: { kicker: "Component", body: "Receives traffic" } },
        "entity:svc": { text: { kicker: "Service", body: "Checks access" } },
      },
    }),
  ],
  entities: {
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
  },
  relations: {
    "relation:gw.svc": {
      id: "relation:gw.svc",
      profile: "archimate@2",
      type: "serving",
      endpoints: [{ role: "source", target: "entity:gw" }, { role: "target", target: "entity:svc" }],
      attributes: {},
    },
  },
};

const processScene = resolveDossierScene({
  kind: "diagram",
  id: "proc-3",
  targetRef: "decision-1",
  alt: "Three step process",
  syntax: "mermaid",
  source: 'flowchart LR\na["Intake"]\nb["Review"]\nc["Publish"]\na -->|Open| b\nb -->|Ship| c',
} as never);

const erdScene = lowerErDiagram(
  [
    "erDiagram",
    "customer {",
    "  uuid id PK",
    "  string email",
    "}",
    "order {",
    "  uuid id PK",
    "  uuid customer_id FK",
    "}",
    'customer ||--o{ order : "places"',
  ].join("\n"),
  "erd-1",
);

describe("folded package groups", () => {
  it("places the labels that compete for space between folded package groups", () => {
    const scene = readDossierScene("packages", densePackageDependencies);
    for (const targetWidth of [undefined, 412]) {
      const { folded } = prepareDossierDiagram(
        "packages", "Package dependencies", scene,
        targetWidth === undefined ? undefined : { targetWidth },
      );
      expect(folded.result.warnings).toEqual([]);
      for (const id of ["occurrence:r.r25", "occurrence:r.r37", "occurrence:r.r39"]) {
        expect(folded.result.labelBoxes).toHaveProperty([id]);
        expect(folded.scene.labels.some(label => label.occurrence === id)).toBe(true);
      }
    }
  });
});

describe("renderDossierDiagramSvg (pure DOM-free Focus diagram SVG export)", () => {
  it("runs in pure Node without a DOM global", () => {
    expect(typeof (globalThis as { document?: unknown }).document).toBe("undefined");
  });

  it.each([
    { label: "generic@1 (fold present)", id: "g1-fold", title: "Generic v1 foldable", scene: generic1FoldScene, foldable: true, childText: "Editor" },
    { label: "generic@1 (fold absent)", id: "g1-flat", title: "Generic v1 flat", scene: ecosystem.scenes.overview!.document, foldable: false },
    { label: "generic@2 + v2 extensions (fold present)", id: "g2-fold", title: "Generic v2 foldable", scene: generic2FoldScene, foldable: true, childText: "Gateway API" },
    { label: "generic@2 + v2 extensions (fold absent)", id: "g2-flat", title: "Generic v2 flat", scene: generic2FlatScene, foldable: false },
    { label: "archimate@2 (fold present)", id: "a2-fold", title: "ArchiMate v2 foldable", scene: archimateFoldScene, foldable: true, childText: "Gateway" },
    { label: "archimate@2 (fold absent)", id: "a2-flat", title: "ArchiMate v2 flat", scene: archimateFlatScene, foldable: false },
    { label: "process@1 (fold absent)", id: "p1-flat", title: "Process flow", scene: processScene, foldable: false },
    { label: "erd@1 (fold absent)", id: "erd-flat", title: "Entity relationship", scene: erdScene, foldable: false },
  ])("renders $label with narrow (<900px) and wide variants and exact fold semantics", ({ id, title, scene, foldable, childText }) => {
    const out = renderDossierDiagramSvg({ id, alt: title, scene });
    expect(out.title).toBe(title);
    assertStandaloneSvg(out.expandedSvg, title);
    assertStandaloneSvg(out.foldedSvg, title);
    assertStandaloneSvg(out.wide.expandedSvg, title);
    assertStandaloneSvg(out.wide.foldedSvg, title);
    assertStandaloneSvg(out.narrow.expandedSvg, title);
    assertStandaloneSvg(out.narrow.foldedSvg, title);

    expect(out.expandedSvg).toBe(out.wide.expandedSvg);
    expect(out.foldedSvg).toBe(out.wide.foldedSvg);

    expect(Number(parseSvgAttr(out.narrow.expandedSvg, "data-viewport-width"))).toBeLessThan(900);
    expect(Number(parseSvgAttr(out.narrow.foldedSvg, "data-viewport-width"))).toBeLessThan(900);
    expect(Number(parseSvgAttr(out.narrow.expandedSvg, "width"))).toBeLessThan(900);
    expect(Number(parseSvgAttr(out.narrow.foldedSvg, "width"))).toBeLessThan(900);

    if (foldable) {
      expect(out.foldedSvg).not.toBe(out.expandedSvg);
      expect(out.narrow.foldedSvg).not.toBe(out.narrow.expandedSvg);
      expect(out.expandedSvg).toContain(childText!);
      expect(out.narrow.expandedSvg).toContain(childText!);
      for (const variant of [out.wide, out.narrow]) {
        if (scene === generic1FoldScene) {
          // A sparse generic container previews its members inside the
          // folded card. Only the expanded drawing has a child node.
          const child = 'data-scene-occurrence="occurrence:e.child"';
          expect(variant.expandedSvg).toContain(child);
          expect(variant.foldedSvg).not.toContain(child);
          expect(variant.foldedSvg).toContain(`>${childText}</text>`);
        } else {
          expect(variant.foldedSvg).not.toContain(childText!);
        }
      }
    } else {
      expect(out.foldedSvg).toBe(out.expandedSvg);
      expect(out.wide.foldedSvg).toBe(out.wide.expandedSvg);
      expect(out.narrow.foldedSvg).toBe(out.narrow.expandedSvg);
    }
  }, 15_000);

  it.each([
    { id: "fold-generic1", title: "Fold generic@1", scene: generic1FoldScene },
    { id: "fold-generic2", title: "Generic v2 foldable container", scene: generic2FoldScene },
    { id: "fold-archimate2", title: "ArchiMate v2 layered architecture", scene: archimateFoldScene },
  ])("produces byte-identical expanded and folded SVGs to the live Focus reader for $id", (fixture) => {
    const checked = readDossierScene(fixture.id, fixture.scene) as SceneDocument;
    const livePrep = prepareDossierDiagram(fixture.id, fixture.title, checked);
    const rendered = renderDossierDiagramSvg({ id: fixture.id, title: fixture.title, scene: fixture.scene });

    expect(Buffer.from(rendered.expandedSvg, "utf8").equals(Buffer.from(livePrep.expanded.svg, "utf8"))).toBe(true);
    expect(Buffer.from(rendered.foldedSvg, "utf8").equals(Buffer.from(livePrep.folded.svg, "utf8"))).toBe(true);
    expect(Buffer.from(rendered.wide.expandedSvg, "utf8").equals(Buffer.from(livePrep.expanded.svg, "utf8"))).toBe(true);
    expect(Buffer.from(rendered.wide.foldedSvg, "utf8").equals(Buffer.from(livePrep.folded.svg, "utf8"))).toBe(true);
  }, 15_000);

  it("accepts either alt or title on the input section", () => {
    const withTitle = renderDossierDiagramSvg({ id: "t1", title: "From title", scene: generic1FoldScene });
    expect(withTitle.title).toBe("From title");
    expect(withTitle.expandedSvg).toContain("<title>From title</title>");

    const withAlt = renderDossierDiagramSvg({ id: "t2", alt: "From alt", scene: generic1FoldScene });
    expect(withAlt.title).toBe("From alt");
    expect(withAlt.expandedSvg).toContain("<title>From alt</title>");
  });

  it("refuses unsupported profiles, missing scenes, and invalid sections with DossierDiagramError", () => {
    const unsupportedProfile = {
      documentId: "document:uml-bad",
      schemaVersion: { major: 1, minor: 1 },
      revision: 0,
      profileRefs: ["uml@2"],
      typeDefinitions: {},
      ports: {},
      resources: {},
      extensions: [],
      entities: {
        "entity:a": { id: "entity:a", profile: "uml@2", type: "class", attributes: { name: { kind: "text", value: "ClassA" } } },
      },
      relations: {},
    };
    expect(() => renderDossierDiagramSvg({ id: "bad-uml", alt: "Bad UML", scene: unsupportedProfile })).toThrowError(
      DossierDiagramError,
    );
    expect(() => renderDossierDiagramSvg({ id: "bad-uml", alt: "Bad UML", scene: unsupportedProfile })).toThrow(
      expect.objectContaining({ sectionId: "bad-uml", code: "diagram-source-unsupported" }),
    );
    expect(() => renderDossierDiagramSvg({ id: "missing-scene", alt: "No scene" } as never)).toThrow(
      expect.objectContaining({ sectionId: "missing-scene", code: "diagram-source-unsupported" }),
    );
  });

  it("refuses overflowing text with DossierDiagramError (diagram-layout-refused) and stays free of DOM, Node builtins, and dynamic imports", () => {
    const overflow = structuredClone(generic1FoldScene);
    overflow.entities["entity:child"].attributes.name.value = "W".repeat(180);
    expect(() => renderDossierDiagramSvg({ id: "overflow-1", alt: "Overflow", scene: overflow })).toThrow(
      expect.objectContaining({ sectionId: "overflow-1", code: "diagram-layout-refused" }),
    );

    const files = [
      readFileSync(join(here, "..", "src", "focus-diagrams", "diagram-svg.ts"), "utf8"),
      readFileSync(join(here, "..", "src", "ports", "diagram-svg.ts"), "utf8"),
    ];
    for (const source of files) {
      expect(source).not.toMatch(/\b(document|window|navigator)\b/);
      expect(source).not.toMatch(/["']node:/);
      expect(source).not.toMatch(/\bimport\s*\(/);
    }
  });
});
