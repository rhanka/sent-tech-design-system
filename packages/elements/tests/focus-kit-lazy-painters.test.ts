// @vitest-environment jsdom
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { cpSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { afterEach, describe, expect, it, vi } from "vitest";
import { baseDigest, canonicalJson } from "@sentropic/focus/editing";
import { renderHtml } from "@sentropic/focus";
import { assertFocusDocument } from "@sentropic/focus/validate";
import { createProfilePainterBridge, type ProfilePainterKey } from "@sentropic/diagram-canvas/profile-painters";
import { collectDossierProfilePainters, PROFILE_PAINTER_KEYS } from "../src/focus-diagrams/profile-painters.js";
import { resolveDossierScene } from "../src/focus-diagrams/diagram-source.js";
import { renderDossierDiagramSvg } from "../src/ports/diagram-svg.js";
import { buildDossierViews } from "../src/ports/dossier-views.js";
import { mountDossier } from "../src/element/dom/dossier-mount.js";
import {
  ensureDossierProfilePainters,
  ensureHttpProfilePainters,
  ensureOfflineProfilePainters,
} from "../src/element/dom/dossier-painter-loader.js";
import { assembleStandaloneDossier } from "../dist/focus-kit.js";
import b5 from "./fixtures/focus-artifact/b5.json";
import decisionV1 from "./fixtures/focus-artifact/decision-v1.json";
import decisionV2 from "./fixtures/focus-artifact/decision-v2.json";
import report from "./fixtures/focus-artifact/report.json";
import parityBaseline from "./fixtures/focus-kit-lazy-painters-baseline.json";

const PACKAGE_DIR = join(import.meta.dirname, "..");
const KIT_DIR = join(PACKAGE_DIR, "dist", "focus-kit");
const KIT_MANIFEST_PATH = join(PACKAGE_DIR, "dist", "focus-kit-manifest.json");
const ARCHIMATE_ORG_FIXTURE = JSON.parse(
  readFileSync(
    join(PACKAGE_DIR, "..", "diagram-canvas", "tests", "fixtures", "archimate-sparx", "organization.scene.json"),
    "utf8",
  ),
) as { readonly title: string; readonly scene: Record<string, unknown> };

function realErdScene(): Record<string, unknown> {
  const source = [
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
  ].join("\n");
  return resolveDossierScene({
    kind: "diagram",
    id: "diag-erd",
    targetRef: decisionV1.ref,
    alt: "Order data model",
    syntax: "mermaid",
    source,
  } as never) as unknown as Record<string, unknown>;
}

function realProcessScene(): Record<string, unknown> {
  const source = [
    "flowchart LR",
    'intake["Intake"]',
    'review["Review"]',
    "intake -->|Submit| review",
  ].join("\n");
  return resolveDossierScene({
    kind: "diagram",
    id: "diag-process",
    targetRef: decisionV1.ref,
    alt: "Approval workflow",
    syntax: "mermaid",
    source,
  } as never) as unknown as Record<string, unknown>;
}

function realDataflowScene(): Record<string, unknown> {
  return {
    documentId: "document:lazy-dataflow",
    schemaVersion: { major: 1, minor: 1 },
    revision: 0,
    profileRefs: ["dataflow@1"],
    typeDefinitions: {},
    ports: {},
    resources: {},
    extensions: [],
    entities: {
      "entity:ingest": {
        id: "entity:ingest",
        profile: "dataflow@1",
        type: "stage",
        attributes: { name: { kind: "text", value: "Ingest" } },
      },
      "entity:serve": {
        id: "entity:serve",
        profile: "dataflow@1",
        type: "stage",
        attributes: { name: { kind: "text", value: "Serve" } },
      },
      "entity:orders-api": {
        id: "entity:orders-api",
        profile: "dataflow@1",
        type: "node",
        attributes: { name: { kind: "text", value: "Orders API" }, kind: { kind: "enum", value: "source" } },
      },
      "entity:mart": {
        id: "entity:mart",
        profile: "dataflow@1",
        type: "node",
        attributes: { name: { kind: "text", value: "Orders mart" }, kind: { kind: "enum", value: "sink" } },
      },
    },
    relations: {
      "relation:ingest.orders-api": {
        id: "relation:ingest.orders-api",
        profile: "dataflow@1",
        type: "inStage",
        endpoints: [
          { role: "stage", target: "entity:ingest" },
          { role: "node", target: "entity:orders-api" },
        ],
        attributes: {},
      },
      "relation:serve.mart": {
        id: "relation:serve.mart",
        profile: "dataflow@1",
        type: "inStage",
        endpoints: [
          { role: "stage", target: "entity:serve" },
          { role: "node", target: "entity:mart" },
        ],
        attributes: {},
      },
      "relation:orders-api.mart": {
        id: "relation:orders-api.mart",
        profile: "dataflow@1",
        type: "flow",
        endpoints: [
          { role: "source", target: "entity:orders-api" },
          { role: "target", target: "entity:mart" },
        ],
        attributes: { label: { kind: "text", value: "push" }, kind: { kind: "enum", value: "stream" } },
      },
    },
  };
}

function realSequenceScene(): Record<string, unknown> {
  return {
    documentId: "document:lazy-seq",
    schemaVersion: { major: 1, minor: 1 },
    revision: 0,
    profileRefs: ["sequence@1"],
    typeDefinitions: {},
    entities: {
      "entity:client": {
        id: "entity:client",
        profile: "sequence@1",
        type: "participant",
        attributes: {
          name: { kind: "text", value: "Client" },
          order: { kind: "quantity", value: 0, unit: "index" },
        },
      },
      "entity:api": {
        id: "entity:api",
        profile: "sequence@1",
        type: "participant",
        attributes: {
          name: { kind: "text", value: "API" },
          order: { kind: "quantity", value: 1, unit: "index" },
        },
      },
    },
    relations: {
      "relation:client.api": {
        id: "relation:client.api",
        profile: "sequence@1",
        type: "message",
        endpoints: [
          { role: "from", target: "entity:client" },
          { role: "to", target: "entity:api" },
        ],
        attributes: {
          label: { kind: "text", value: "GET /dossier" },
          kind: { kind: "enum", value: "sync" },
          step: { kind: "quantity", value: 0, unit: "index" },
        },
      },
    },
    ports: {},
    resources: {},
    extensions: [],
  };
}

function realStateScene(): Record<string, unknown> {
  return {
    documentId: "document:lazy-state",
    schemaVersion: { major: 1, minor: 1 },
    revision: 0,
    profileRefs: ["state@1"],
    typeDefinitions: {},
    ports: {},
    resources: {},
    extensions: [],
    entities: {
      "entity:draft": {
        id: "entity:draft",
        profile: "state@1",
        type: "state",
        attributes: {
          name: { kind: "text", value: "Draft" },
          kind: { kind: "enum", value: "initial" },
        },
      },
      "entity:approved": {
        id: "entity:approved",
        profile: "state@1",
        type: "state",
        attributes: {
          name: { kind: "text", value: "Approved" },
          kind: { kind: "enum", value: "final" },
        },
      },
    },
    relations: {
      "relation:draft.approved": {
        id: "relation:draft.approved",
        profile: "state@1",
        type: "transition",
        endpoints: [
          { role: "source", target: "entity:draft" },
          { role: "target", target: "entity:approved" },
        ],
        attributes: { event: { kind: "text", value: "sign off" } },
      },
    },
  };
}

function mixedProfileDossier() {
  return {
    ...decisionV1,
    sections: [
      ...decisionV1.sections,
      {
        kind: "diagram",
        id: "diag-archimate",
        targetRef: decisionV1.ref,
        syntax: "mermaid",
        source: "scene:archimate",
        alt: ARCHIMATE_ORG_FIXTURE.title,
        scene: ARCHIMATE_ORG_FIXTURE.scene,
      },
      {
        kind: "diagram",
        id: "diag-erd",
        targetRef: decisionV1.ref,
        syntax: "mermaid",
        source: "scene:erd",
        alt: "Order data model",
        scene: realErdScene(),
      },
      {
        kind: "diagram",
        id: "diag-process",
        targetRef: decisionV1.ref,
        syntax: "mermaid",
        source: "scene:process",
        alt: "Approval workflow",
        scene: realProcessScene(),
      },
      {
        kind: "diagram",
        id: "diag-sequence",
        targetRef: decisionV1.ref,
        syntax: "mermaid",
        source: "scene:sequence",
        alt: "Checkout sequence",
        scene: realSequenceScene(),
      },
      {
        kind: "diagram",
        id: "diag-state",
        targetRef: decisionV1.ref,
        syntax: "mermaid",
        source: "scene:state",
        alt: "Review lifecycle",
        scene: realStateScene(),
      },
    ],
  };
}

function cspHash(text: string): string {
  return `'sha256-${createHash("sha256").update(text).digest("base64")}'`;
}

function dossierWithScene(profile: string) {
  return {
    ...decisionV1,
    sections: decisionV1.sections.map((section) =>
      section.kind === "diagram"
        ? {
            ...section,
            scene: {
              documentId: `document:test-${profile}`,
              schemaVersion: { major: 1, minor: 1 },
              revision: 0,
              profileRefs: [profile],
              typeDefinitions: {},
              ports: {},
              resources: {},
              extensions: [],
              entities: {},
              relations: {},
            },
          }
        : section,
    ),
  };
}

describe("Focus kit lazy profile painters", () => {
  it("maps every supported diagram profile to its lazy painter chunk key", () => {
    expect(collectDossierProfilePainters(report)).toEqual([]);
    expect(collectDossierProfilePainters(dossierWithScene("generic@1"))).toEqual([]);
    expect(collectDossierProfilePainters(dossierWithScene("generic@2"))).toEqual([]);
    expect(collectDossierProfilePainters(dossierWithScene("archimate@2"))).toEqual(["archimate"]);
    expect(collectDossierProfilePainters(dossierWithScene("erd@1"))).toEqual(["erd"]);
    expect(collectDossierProfilePainters(dossierWithScene("process@1"))).toEqual(["process"]);
    expect(collectDossierProfilePainters(dossierWithScene("dataflow@1"))).toEqual(["process"]);
    expect(collectDossierProfilePainters(dossierWithScene("sequence@1"))).toEqual(["sequence"]);
    expect(collectDossierProfilePainters(dossierWithScene("state@1"))).toEqual(["state"]);
  });

  it("collects painters from views companion and mixed-profile entities/relations", () => {
    const mixed = {
      ...decisionV1,
      sections: decisionV1.sections.map((section) =>
        section.kind === "diagram"
          ? {
              ...section,
              scene: {
                profileRefs: ["generic@2"],
                entities: {
                  "entity:a": { profile: "archimate@2" },
                },
                relations: {},
              },
            }
          : section,
      ),
    };
    const views = {
      diagrams: {
        other: {
          scene: {
            profileRefs: ["erd@1"],
            entities: {},
            relations: {},
          },
        },
      },
    };
    expect(collectDossierProfilePainters(mixed, views)).toEqual(["archimate", "erd"]);
  });

  it("ships all five profile painter chunks in the Focus kit manifest with zero static imports", () => {
    const manifest = JSON.parse(readFileSync(KIT_MANIFEST_PATH, "utf8")) as {
      files: { path: string; mimeType: string; size: number; sha256: string }[];
    };
    const paths = manifest.files.map((file) => file.path);
    expect(paths).toContain("index.html");
    expect(paths).toContain("renderer/dossier.css");
    expect(paths).toContain("renderer/dossier.js");
    for (const key of PROFILE_PAINTER_KEYS) {
      const rel = `renderer/painters/${key}.js`;
      expect(paths).toContain(rel);
      const source = readFileSync(join(KIT_DIR, rel), "utf8");
      expect(source).not.toMatch(/^\s*import\s+/m);
      expect(source).not.toMatch(/\beval\s*\(|\bnew\s+Function\b/);
      expect(source).toContain(`__stFocusPainterFactories`);
    }
  });

  it("embeds zero painter chunks for text-only and generic standalone offline dossiers", () => {
    const baseJs = readFileSync(join(KIT_DIR, "renderer", "dossier.js"), "utf8").replace(/<\/script/gi, "<\\/script");
    for (const doc of [report, dossierWithScene("generic@1"), dossierWithScene("generic@2")]) {
      const html = assembleStandaloneDossier({ document: canonicalJson(doc) });
      const moduleScripts = [...html.matchAll(/<script type="module">([\s\S]*?)<\/script>/g)];
      expect(moduleScripts).toHaveLength(1);
      expect(html).toContain(`script-src ${cspHash(baseJs)}`);
    }
  });

  it.each([
    ["archimate@2", "archimate"],
    ["erd@1", "erd"],
    ["process@1", "process"],
    ["dataflow@1", "process"],
    ["sequence@1", "sequence"],
    ["state@1", "state"],
  ] as const)("embeds only the %s painter chunk in standalone offline HTML with matching CSP hashes", (profile, key) => {
    const baseJs = readFileSync(join(KIT_DIR, "renderer", "dossier.js"), "utf8").replace(/<\/script/gi, "<\\/script");
    const painterJs = readFileSync(join(KIT_DIR, "renderer", "painters", `${key}.js`), "utf8").replace(/<\/script/gi, "<\\/script");
    const html = assembleStandaloneDossier({ document: canonicalJson(dossierWithScene(profile)) });
    const moduleScripts = [...html.matchAll(/<script type="module">([\s\S]*?)<\/script>/g)];
    expect(moduleScripts).toHaveLength(2);
    expect(moduleScripts[0]![1]).toBe(painterJs);
    expect(moduleScripts[1]![1]).toBe(baseJs);
    expect(html).toContain(`script-src ${cspHash(painterJs)} ${cspHash(baseJs)}`);
    expect(html).not.toContain("blob:");
    expect(html).not.toContain("'unsafe-eval'");
  });

  it("still assembles invalid JSON standalone dossiers with zero painter chunks", () => {
    const html = assembleStandaloneDossier({ document: "{invalid json" });
    const moduleScripts = [...html.matchAll(/<script type="module">([\s\S]*?)<\/script>/g)];
    expect(moduleScripts).toHaveLength(1);
  });

  it("fails standalone assembly in Node when a diagram section has neither an inline scene nor a views companion", () => {
    // decision-v1's diagram section carries only an ecosystem: mermaid source
    // and no inline scene. Called with the document alone, assembly must throw
    // the same explicit DossierDiagramError the browser boot used to swallow.
    expect(() => assembleStandaloneDossier({ document: canonicalJson(decisionV1) })).toThrow(
      /Diagram "diagram-1": A scene or a views companion is required/,
    );
    expect(() => assembleStandaloneDossier({ document: canonicalJson(decisionV1) })).toThrow(
      expect.objectContaining({ name: "DossierDiagramError", sectionId: "diagram-1", code: "diagram-views-invalid" }),
    );
  });

  it("still assembles standalone dossiers whose diagram sections carry inline scenes, without companions", () => {
    for (const profile of ["generic@1", "generic@2", "erd@1", "process@1", "sequence@1", "state@1", "archimate@2"]) {
      const html = assembleStandaloneDossier({ document: canonicalJson(dossierWithScene(profile)) });
      const moduleScripts = [...html.matchAll(/<script type="module">([\s\S]*?)<\/script>/g)];
      expect(moduleScripts.length).toBeGreaterThanOrEqual(1);
      expect(html).toContain("data-st-dossier-document");
    }
  });

  it("fails assembly when the views companion omits a source-only diagram section", () => {
    // Two source-only diagrams; the companion covers only one of them.
    const doc = {
      ...decisionV1,
      sections: [
        ...decisionV1.sections,
        {
          kind: "diagram",
          id: "diag-extra",
          targetRef: decisionV1.ref,
          syntax: "mermaid",
          source: "ecosystem:overview",
          alt: "Extra source-only diagram",
        },
      ],
    };
    const views = buildDossierViews(doc, {});
    if (views === undefined) throw new Error("expected views for the two-diagram document");
    // Drop the companion entry for the extra diagram: the remaining section
    // has neither an inline scene nor a views companion.
    const partial = { ...views, diagrams: { "diagram-1": views.diagrams["diagram-1"] } };
    const manifest = {
      contract: "focus-dossier/1",
      document: { digest: views.documentDigest },
      renderer: { digest: views.rendererDigest },
      derived: [{
        path: "views.json",
        digest: baseDigest(partial),
        bytes: new TextEncoder().encode(canonicalJson(partial)).length,
        mimeType: "application/json",
      }],
    };
    expect(() => assembleStandaloneDossier({
      document: canonicalJson(doc),
      manifest: canonicalJson(manifest),
      views: canonicalJson(partial),
    })).toThrow(/Diagram "diag-extra": A scene or a views companion is required/);
  });

  it("fails standalone assembly explicitly when any required painter asset is missing", () => {
    const scratch = mkdtempSync(join(tmpdir(), "focus-kit-missing-painter-"));
    try {
      const repoRoot = join(PACKAGE_DIR, "..", "..");
      writeFileSync(join(scratch, "package.json"), JSON.stringify({ type: "module" }), "utf8");
      symlinkSync(join(repoRoot, "node_modules"), join(scratch, "node_modules"), "dir");
      symlinkSync(join(PACKAGE_DIR, "dist", "focus-diagrams"), join(scratch, "focus-diagrams"), "dir");
      cpSync(join(PACKAGE_DIR, "dist", "focus-kit.js"), join(scratch, "focus-kit.js"));
      cpSync(KIT_DIR, join(scratch, "focus-kit"), { recursive: true });
      rmSync(join(scratch, "focus-kit", "renderer", "painters", "erd.js"));

      const mixedDoc = {
        ...decisionV1,
        sections: [
          ...decisionV1.sections.filter((s) => s.kind !== "diagram"),
          {
            kind: "diagram",
            id: "diag-arch",
            targetRef: decisionV1.ref,
            syntax: "mermaid",
            source: "scene:arch",
            alt: "ArchiMate diagram",
            scene: { profileRefs: ["archimate@2"], entities: {}, relations: {} },
          },
          {
            kind: "diagram",
            id: "diag-erd",
            targetRef: decisionV1.ref,
            syntax: "mermaid",
            source: "scene:erd",
            alt: "ERD diagram",
            scene: { profileRefs: ["erd@1"], entities: {}, relations: {} },
          },
        ],
      };
      writeFileSync(join(scratch, "doc.json"), canonicalJson(mixedDoc), "utf8");
      const probe = spawnSync(
        process.execPath,
        [
          "--input-type=module",
          "-e",
          `import { readFileSync } from "node:fs";
           import { assembleStandaloneDossier } from ${JSON.stringify(pathToFileURL(join(scratch, "focus-kit.js")).href)};
           assembleStandaloneDossier({ document: readFileSync(${JSON.stringify(join(scratch, "doc.json"))}, "utf8") });`,
        ],
        { encoding: "utf8" },
      );
      expect(probe.status).not.toBe(0);
      expect(probe.stderr).toMatch(/renderer\/painters\/erd\.js/);
    } finally {
      rmSync(scratch, { recursive: true, force: true });
    }
  });
});

/**
 * Instantiate the built painter chunks through the shipped bridge, exactly like
 * the kit does at runtime, so the loader tests exercise real painter shapes.
 */
async function builtPainterShapes(): Promise<Record<ProfilePainterKey, Record<string, unknown>>> {
  const bridge = createProfilePainterBridge();
  const shapes = await Promise.all(PROFILE_PAINTER_KEYS.map(async (key) => {
    const mod = await import(
      /* @vite-ignore */ pathToFileURL(join(KIT_DIR, "renderer", "painters", `${key}.js`)).href
    ) as { readonly default: (value: unknown) => Record<string, unknown> };
    return [key, mod.default(bridge)] as const;
  }));
  return Object.fromEntries(shapes) as Record<ProfilePainterKey, Record<string, unknown>>;
}

function companionOptions(doc: unknown) {
  const views = buildDossierViews(doc, {});
  if (views === undefined) return {};
  return {
    views,
    manifest: {
      contract: "focus-dossier/1",
      document: { digest: views.documentDigest },
      renderer: { digest: views.rendererDigest },
      derived: [
        {
          path: "views.json",
          digest: baseDigest(views),
          bytes: new TextEncoder().encode(canonicalJson(views)).length,
          mimeType: "application/json",
        },
      ],
    },
  };
}

describe("Focus kit painter loader failure isolation and mixed-profile E2E", () => {
  const cleanups: (() => void)[] = [];
  let cachedMixed: { doc: ReturnType<typeof mixedProfileDossier>; opts: ReturnType<typeof companionOptions> } | undefined;
  const getMixed = () => {
    if (cachedMixed === undefined) {
      const doc = mixedProfileDossier();
      cachedMixed = { doc, opts: companionOptions(doc) };
    }
    return cachedMixed;
  };

  afterEach(() => {
    for (const dispose of cleanups.splice(0).reverse()) dispose();
    document.body.replaceChildren();
    vi.restoreAllMocks();
  });

  it("offline loader never triggers dynamic import and isolates missing or throwing embedded factories", async () => {
    const registered = new Map<ProfilePainterKey, unknown>();
    const importSpy = vi.fn();
    const { doc } = getMixed();
    const shapes = await builtPainterShapes();
    const result = await ensureDossierProfilePainters(doc, undefined, {
      mode: "offline",
      hasPainter: (key) => registered.has(key),
      registerPainter: (key, painter) => {
        registered.set(key, painter);
      },
      getEmbeddedFactories: () =>
        ({
          archimate: () => shapes.archimate,
          // erd intentionally missing
          process: () => {
            throw new Error("process factory exploded");
          },
          sequence: () => shapes.sequence,
          state: () => shapes.state,
        }) as never,
      importChunk: importSpy,
    });

    expect(importSpy).not.toHaveBeenCalled();
    expect(result.loaded).toEqual(["archimate", "sequence", "state"]);
    expect([...result.failed.keys()].sort()).toEqual(["erd", "process"]);
    expect(result.failed.get("erd")?.message).toMatch(/missing/i);
    expect(result.failed.get("process")?.message).toMatch(/process factory exploded/);
    expect(registered.has("archimate")).toBe(true);
    expect(registered.has("sequence")).toBe(true);
    expect(registered.has("state")).toBe(true);
    expect(registered.has("erd")).toBe(false);
    expect(registered.has("process")).toBe(false);
  }, 20_000);

  it("HTTP loader loads healthy chunks in parallel and isolates rejected or throwing chunks", async () => {
    const registered = new Map<ProfilePainterKey, unknown>();
    const requested: string[] = [];
    const { doc } = getMixed();
    const shapes = await builtPainterShapes();
    const result = await ensureHttpProfilePainters(doc, undefined, {
      hasPainter: (key) => registered.has(key),
      registerPainter: (key, painter) => {
        registered.set(key, painter);
      },
      getEmbeddedFactories: () => undefined,
      importChunk: async (specifier) => {
        requested.push(specifier);
        if (specifier === "./painters/erd.js") {
          throw new Error("HTTP 404 for erd.js");
        }
        if (specifier === "./painters/state.js") {
          return {
            default: () => {
              throw new Error("state factory init failed");
            },
          };
        }
        const key = specifier.slice("./painters/".length, -".js".length) as ProfilePainterKey;
        return { default: () => shapes[key] };
      },
    });

    expect(requested.sort()).toEqual([
      "./painters/archimate.js",
      "./painters/erd.js",
      "./painters/process.js",
      "./painters/sequence.js",
      "./painters/state.js",
    ]);
    expect(result.loaded).toEqual(["archimate", "process", "sequence"]);
    expect([...result.failed.keys()].sort()).toEqual(["erd", "state"]);
    expect(result.failed.get("erd")?.message).toMatch(/404/);
    expect(result.failed.get("state")?.message).toMatch(/state factory init failed/);
  });

  it("renders a mixed-profile dossier end-to-end with every profile painting its live diagram", () => {
    const host = document.createElement("div");
    document.body.append(host);
    const dossier = mountDossier(host);
    cleanups.push(() => dossier.destroy());

    const { doc, opts } = getMixed();
    dossier.render(doc, opts);

    expect(host.querySelector("header h1")?.textContent).toBe(doc.title);
    expect(host.querySelectorAll("[data-st-diagram]")).toHaveLength(6);
    expect(host.querySelectorAll("[data-st-diagram-error]")).toHaveLength(0);

    for (const id of ["diagram-1", "diag-archimate", "diag-erd", "diag-process", "diag-sequence", "diag-state"]) {
      const fig = host.querySelector(`[data-st-diagram="${id}"]`);
      expect(fig, `diagram ${id} must be rendered`).not.toBeNull();
      expect(fig?.querySelector("svg"), `diagram ${id} must paint an SVG`).not.toBeNull();
    }
    expect(host.querySelector('[data-st-diagram="diag-archimate"]')?.innerHTML).toContain("st-diagramArchimateCard");
    expect(host.querySelector('[data-st-diagram="diag-erd"]')?.innerHTML).toContain("st-diagramErd");
    expect(host.querySelector('[data-st-diagram="diag-process"]')?.innerHTML).toContain("st-diagramProcess");
    expect(host.querySelector('[data-st-diagram="diag-sequence"]')?.innerHTML).toContain("st-diagramSequence");
    expect(host.querySelector('[data-st-diagram="diag-state"]')?.innerHTML).toContain("st-diagramState");
  }, 30_000);

  it("degrades only the diagram whose painter chunk failed (offline and HTTP modes) while rendering the rest of the dossier", async () => {
    const { doc, opts } = getMixed();
    const shapes = await builtPainterShapes();

    const offlineRegistered = new Map<ProfilePainterKey, unknown>();
    const offlineResult = ensureOfflineProfilePainters(doc, opts.views, {
      hasPainter: (key) => offlineRegistered.has(key),
      registerPainter: (key, painter) => {
        offlineRegistered.set(key, painter);
      },
      getEmbeddedFactories: () =>
        ({
          archimate: () => shapes.archimate,
          // erd missing offline
          process: () => shapes.process,
          sequence: () => shapes.sequence,
          state: () => shapes.state,
        }) as never,
    });

    const httpRegistered = new Map<ProfilePainterKey, unknown>();
    const httpResult = await ensureHttpProfilePainters(doc, opts.views, {
      hasPainter: (key) => httpRegistered.has(key),
      registerPainter: (key, painter) => {
        httpRegistered.set(key, painter);
      },
      getEmbeddedFactories: () => undefined,
      importChunk: async (specifier) => {
        if (specifier === "./painters/erd.js") throw new Error("HTTP 404 for erd.js");
        const key = specifier.slice("./painters/".length, -".js".length) as ProfilePainterKey;
        return { default: () => shapes[key] };
      },
    });

    for (const [label, failedPainters] of [
      ["offline", offlineResult.failed],
      ["http", httpResult.failed],
    ] as const) {
      const host = document.createElement("div");
      document.body.append(host);
      const dossier = mountDossier(host);
      cleanups.push(() => dossier.destroy());

      const ready = vi.fn();
      host.addEventListener("st-dossier-ready", ready);

      dossier.render(doc, { ...opts, failedPainters });

      expect(ready, `${label}: st-dossier-ready must still fire`).toHaveBeenCalledOnce();
      expect(host.querySelector("header h1")?.textContent).toBe(doc.title);
      expect(host.textContent).not.toContain("The dossier could not be loaded.");

      const degraded = host.querySelector('[data-st-diagram="diag-erd"]');
      const alert = degraded?.querySelector('[data-st-diagram-error="diag-erd"][role="alert"]');
      expect(alert, `${label}: degraded diagram must render visible role=alert error`).not.toBeNull();
      expect(alert?.getAttribute("data-st-failed-painters")).toBe("erd");
      expect(alert?.textContent).toContain("Order data model");
      expect(alert?.textContent).toContain("erd");
      expect(degraded?.querySelector("svg")).toBeNull();

      for (const id of ["diagram-1", "diag-archimate", "diag-process", "diag-sequence", "diag-state"]) {
        const fig = host.querySelector(`[data-st-diagram="${id}"]`);
        expect(fig?.querySelector("[data-st-diagram-error]"), `${label}: ${id} must not be degraded`).toBeNull();
        expect(fig?.querySelector("svg"), `${label}: healthy diagram ${id} must paint its SVG`).not.toBeNull();
      }
    }
  }, 30_000);

  it("treats a wrong-shape painter chunk as failed and degrades only its diagram", async () => {
    const { doc, opts } = getMixed();
    const shapes = await builtPainterShapes();
    // Yesterday's cached chunk: it loads and its factory runs, but the export
    // the current renderer calls is not there (and neither are the others).
    const shortErd = { ...shapes.erd };
    delete shortErd.renderErdCardSvg;
    delete shortErd.renderErdTable;

    const offlineRegistered = new Map<ProfilePainterKey, unknown>();
    const offlineResult = ensureOfflineProfilePainters(doc, opts.views, {
      hasPainter: (key) => offlineRegistered.has(key),
      registerPainter: (key, painter) => {
        offlineRegistered.set(key, painter);
      },
      getEmbeddedFactories: () =>
        ({
          archimate: () => shapes.archimate,
          erd: () => shortErd,
          process: () => shapes.process,
          sequence: () => shapes.sequence,
          state: () => shapes.state,
        }) as never,
    });

    const httpRegistered = new Map<ProfilePainterKey, unknown>();
    const httpResult = await ensureHttpProfilePainters(doc, opts.views, {
      hasPainter: (key) => httpRegistered.has(key),
      registerPainter: (key, painter) => {
        httpRegistered.set(key, painter);
      },
      getEmbeddedFactories: () => undefined,
      importChunk: async (specifier) => {
        const key = specifier.slice("./painters/".length, -".js".length) as ProfilePainterKey;
        return { default: () => (key === "erd" ? {} : shapes[key]) };
      },
    });

    expect(offlineResult.loaded).toEqual(["archimate", "process", "sequence", "state"]);
    expect([...offlineResult.failed.keys()]).toEqual(["erd"]);
    expect(offlineResult.failed.get("erd")?.message).toMatch(/renderErdCardSvg/);
    expect(offlineRegistered.has("erd")).toBe(false);

    expect(httpResult.loaded).toEqual(["archimate", "process", "sequence", "state"]);
    expect([...httpResult.failed.keys()]).toEqual(["erd"]);
    expect(httpResult.failed.get("erd")?.message).toMatch(/layoutErd/);
    expect(httpRegistered.has("erd")).toBe(false);

    for (const [label, failedPainters] of [
      ["offline", offlineResult.failed],
      ["http", httpResult.failed],
    ] as const) {
      const host = document.createElement("div");
      document.body.append(host);
      const dossier = mountDossier(host);
      cleanups.push(() => dossier.destroy());

      const ready = vi.fn();
      host.addEventListener("st-dossier-ready", ready);

      dossier.render(doc, { ...opts, failedPainters });

      expect(ready, `${label}: st-dossier-ready must still fire`).toHaveBeenCalledOnce();
      expect(host.querySelector("header h1")?.textContent).toBe(doc.title);
      expect(host.textContent).not.toContain("The dossier could not be loaded.");

      const alert = host.querySelector('[data-st-diagram="diag-erd"] [data-st-diagram-error="diag-erd"][role="alert"]');
      expect(alert, `${label}: the wrong-shape chunk must degrade its own diagram`).not.toBeNull();
      expect(alert?.getAttribute("data-st-failed-painters")).toBe("erd");

      for (const id of ["diagram-1", "diag-archimate", "diag-process", "diag-sequence", "diag-state"]) {
        const fig = host.querySelector(`[data-st-diagram="${id}"]`);
        expect(fig?.querySelector("[data-st-diagram-error]"), `${label}: ${id} must not be degraded`).toBeNull();
        expect(fig?.querySelector("svg"), `${label}: healthy diagram ${id} must paint its SVG`).not.toBeNull();
      }
    }
  }, 30_000);
});

// The process painter supplies process@1 and dataflow@1. Both use the reviewed
// card branch output at ad2a59240. Narrow ERD SVGs use the reviewed phone
// layout at d11319b82. Generic SVGs and embedded views use R7.
describe("Focus kit byte-identical parity against the main and R7 baselines", () => {
  const sha256 = (text: string) => `sha256:${createHash("sha256").update(text, "utf8").digest("hex")}`;

  function computeParityDigests() {
    const genericScene = resolveDossierScene(decisionV1.sections.find((s) => s.kind === "diagram") as never);
    const hashDiagramCase = (id: string, alt: string, scene: unknown) => {
      const rendered = renderDossierDiagramSvg({ id, alt, scene });
      const doc = {
        ...decisionV1,
        sections: [
          ...decisionV1.sections.filter((s) => s.kind !== "diagram"),
          { kind: "diagram", id, targetRef: decisionV1.ref, syntax: "mermaid", source: `scene:${id}`, alt, scene },
        ],
      };
      const views = buildDossierViews(doc, {});
      return {
        wideExpandedSvg: sha256(rendered.wide.expandedSvg),
        wideFoldedSvg: sha256(rendered.wide.foldedSvg),
        narrowExpandedSvg: sha256(rendered.narrow.expandedSvg),
        narrowFoldedSvg: sha256(rendered.narrow.foldedSvg),
        views: sha256(canonicalJson(views)),
      };
    };
    const hashDossierCase = (doc: unknown) => {
      const html = renderHtml(assertFocusDocument(doc), {
        renderMarkdown: (md) => md,
        sanitizeHtml: (s) => s,
      });
      const views = buildDossierViews(doc, {});
      return {
        focusHtml: sha256(html),
        views: views === undefined ? null : sha256(canonicalJson(views)),
      };
    };
    return {
      dossiers: {
        "decision-v1": hashDossierCase(decisionV1),
        "decision-v2": hashDossierCase(decisionV2),
        report: hashDossierCase(report),
        b5: hashDossierCase(b5),
      },
      profiles: {
        "generic@1": hashDiagramCase("diagram-1", "Shared rendering overview", genericScene),
        "archimate@2": hashDiagramCase("diag-archimate", ARCHIMATE_ORG_FIXTURE.title, ARCHIMATE_ORG_FIXTURE.scene),
        "erd@1": hashDiagramCase("diag-erd", "Order data model", realErdScene()),
        "process@1": hashDiagramCase("diag-process", "Approval workflow", realProcessScene()),
        "dataflow@1": hashDiagramCase("diag-dataflow", "Orders dataflow", realDataflowScene()),
        "sequence@1": hashDiagramCase("diag-sequence", "Checkout sequence", realSequenceScene()),
        "state@1": hashDiagramCase("diag-state", "Review lifecycle", realStateScene()),
      },
    };
  }

  it("renders the generic overview with full cards and scaled R7 strokes in both layouts", () => {
    const scene = resolveDossierScene(decisionV1.sections.find((s) => s.kind === "diagram") as never);
    const { wide, narrow } = renderDossierDiagramSvg({ id: "diagram-1", alt: "Shared rendering overview", scene });
    for (const { expandedSvg } of [wide, narrow]) {
      expect(expandedSvg).toContain('width="460" height="200"');
      expect(expandedSvg).toMatch(/data-connector-mode="r7"[^>]*stroke-width="3\.5"/);
    }
    expect(narrow.expandedSvg).toContain('data-display-scale="0.45"');
  });

  it("matches committed SHA-256 baselines across all dossiers and diagram profiles", () => {
    expect(parityBaseline.baselineCommit).toBe("73c9cef21b63f22cfcb0f57e3f5f5faf38df94e2");
    expect(parityBaseline.baselineShortSha).toBe("73c9cef21");
    // Only the generic overview and the two decision views embedding it use
    // the R7 baseline. Process and dataflow use the #452 card painter.
    expect(parityBaseline.architectureCommit).toBe("7c0483818cf0002373d845753028cc3d9ea92b36");
    expect(parityBaseline.processPainterCommit).toBe("ad2a59240d6551056b40739ef997ed5a6537e3dd");
    expect(parityBaseline.erdNarrowCommit).toBe("d11319b8232a7ae1414fb0b9dd3a8583c7947bfc");
    // This refresh changed the ArchiMate, ERD, process, dataflow and state SVGs.
    // The shared display ceiling then changed ArchiMate and desktop ERD SVGs.
    // The original dossier and view digests still come from the commits above.
    expect(parityBaseline.profileSvgRefreshCommit).toBe("c2e78157cb94df98f18d49463ee442c2e19dea64");
    const actual = computeParityDigests();
    expect(actual.dossiers).toEqual(parityBaseline.dossiers);
    expect(actual.profiles).toEqual(parityBaseline.profiles);
  }, 30_000);

  it("matches committed baselines when executing the built lazy painter chunks through the bridge", () => {
    const script = `
      import { createHash } from "node:crypto";
      import { readFileSync } from "node:fs";
      import { join } from "node:path";
      import { pathToFileURL } from "node:url";
      import { canonicalJson } from "@sentropic/focus/editing";
      import { createProfilePainterBridge, registerProfilePainter } from "@sentropic/diagram-canvas/profile-painters";
      import { resolveDossierScene } from ${JSON.stringify(pathToFileURL(join(PACKAGE_DIR, "dist", "focus-diagrams", "diagram-source.js")).href)};
      import { renderDossierDiagramSvg } from ${JSON.stringify(pathToFileURL(join(PACKAGE_DIR, "dist", "ports", "diagram-svg.js")).href)};
      import { buildDossierViews } from ${JSON.stringify(pathToFileURL(join(PACKAGE_DIR, "dist", "ports", "dossier-views.js")).href)};

      const bridge = createProfilePainterBridge();
      const keys = ${JSON.stringify([...PROFILE_PAINTER_KEYS])};
      for (const key of keys) {
        const mod = await import(pathToFileURL(join(${JSON.stringify(KIT_DIR)}, "renderer", "painters", key + ".js")).href);
        registerProfilePainter(key, mod.default(bridge));
      }

      const sha256 = (text) => "sha256:" + createHash("sha256").update(text, "utf8").digest("hex");
      const decisionV1 = JSON.parse(readFileSync(${JSON.stringify(join(PACKAGE_DIR, "tests", "fixtures", "focus-artifact", "decision-v1.json"))}, "utf8"));
      const scenes = {
        "generic@1": { id: "diagram-1", alt: "Shared rendering overview", scene: resolveDossierScene(decisionV1.sections.find((s) => s.kind === "diagram")) },
        "archimate@2": { id: "diag-archimate", alt: ${JSON.stringify(ARCHIMATE_ORG_FIXTURE.title)}, scene: ${JSON.stringify(ARCHIMATE_ORG_FIXTURE.scene)} },
        "erd@1": { id: "diag-erd", alt: "Order data model", scene: ${JSON.stringify(realErdScene())} },
        "process@1": { id: "diag-process", alt: "Approval workflow", scene: ${JSON.stringify(realProcessScene())} },
        "dataflow@1": { id: "diag-dataflow", alt: "Orders dataflow", scene: ${JSON.stringify(realDataflowScene())} },
        "sequence@1": { id: "diag-sequence", alt: "Checkout sequence", scene: ${JSON.stringify(realSequenceScene())} },
        "state@1": { id: "diag-state", alt: "Review lifecycle", scene: ${JSON.stringify(realStateScene())} },
      };
      const out = {};
      for (const [profile, { id, alt, scene }] of Object.entries(scenes)) {
        const rendered = renderDossierDiagramSvg({ id, alt, scene });
        const doc = {
          ...decisionV1,
          sections: [
            ...decisionV1.sections.filter((s) => s.kind !== "diagram"),
            { kind: "diagram", id, targetRef: decisionV1.ref, syntax: "mermaid", source: "scene:" + id, alt, scene },
          ],
        };
        const views = buildDossierViews(doc, {});
        out[profile] = {
          wideExpandedSvg: sha256(rendered.wide.expandedSvg),
          wideFoldedSvg: sha256(rendered.wide.foldedSvg),
          narrowExpandedSvg: sha256(rendered.narrow.expandedSvg),
          narrowFoldedSvg: sha256(rendered.narrow.foldedSvg),
          views: sha256(canonicalJson(views)),
        };
      }
      process.stdout.write(JSON.stringify(out));
    `;
    const run = spawnSync(process.execPath, ["--input-type=module", "-e", script], {
      cwd: PACKAGE_DIR,
      encoding: "utf8",
    });
    expect(run.status, run.stderr).toBe(0);
    expect(JSON.parse(run.stdout)).toEqual(parityBaseline.profiles);
  }, 30_000);
});
