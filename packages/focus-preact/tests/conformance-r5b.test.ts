/**
 * Conformance of the exporter and the runtime — review round 1, part B
 * (fix/focus-f1-r5b), against the FROZEN spec
 * `scratchpad/rev/DS-FOCUS-CONTRACTS-v1.0.md`.
 *
 * One block per finding, each quoting the clause it enforces. Where the review
 * and the spec disagreed, the spec wins; the quote is the argument.
 */

import { readFileSync } from "node:fs";
import { beforeAll, describe, expect, it } from "vitest";
import { buildStandalone, clientContracts } from "../src/artifact/standalone.js";
import type { BuildResult } from "../src/artifact/standalone.js";
import {
  assetDataUrl,
  assetDigestOf,
  createInventory,
  inventoryWitness,
  resolveAssets,
  verifyAssetBytes,
} from "../src/assets.js";
import type { AssetInventory } from "../src/assets.js";
import { digestOf } from "../src/canonical.js";
import type { JsonValue } from "../src/canonical.js";
import { dsModuleOf } from "../src/adapters/index.js";
import { adapterClosure, runtimeClosure, verifyImplementationClosure } from "../src/implementation.js";
import { dispatchEvent, initialState } from "../src/runtime/dispatch.js";
import type { RuntimeState } from "../src/runtime/dispatch.js";
import { validateDossier } from "../src/validate/index.js";
import type { ComponentSection, Contract, ContractDossier } from "../src/types.js";
import { clone, contract, fixture, inventory, nodeEntries, paths, snapshot } from "./helpers.js";

const DIGEST = `sha256:${"a".repeat(64)}`;

function demoSection(index: number): ComponentSection {
  return fixture("dossier.demo.json").sections[index] as unknown as ComponentSection;
}

/**
 * The same section WITH the illustration the demo no longer declares.
 *
 * r15: the demo shipped `summary-image`, a 96 × 60 placeholder gradient painted
 * full width above a Tile under a decorative `alt=""` — an unlabelled block. The
 * media capability is still covered here, on a section that declares it on
 * purpose, instead of on the demo everyone reads.
 */
function illustratedSection(index: number): ComponentSection {
  const section = clone(demoSection(index)) as unknown as { props: { values: { image: JsonValue } } };
  section.props.values.image = { assetId: "summary-image" };
  return section as unknown as ComponentSection;
}

function memory(initial: readonly { name: string; value: JsonValue }[]): RuntimeState {
  const map = new Map<string, JsonValue>(initial.map((entry) => [entry.name, entry.value]));
  return {
    get: (name) => map.get(name),
    set: (name, value) => void map.set(name, value),
    names: () => [...map.keys()].sort(),
  };
}

describe("P1-2 — implementation digests cover the real closure (§2.2)", () => {
  it("recomputes runtimeDigest and every adapterDigest from the files", () => {
    const roots = { packageDir: paths().packageRoot, repoRoot: paths().repoRoot };
    // r13: the runtime identity includes the Node-conditioned entries, so the
    // recomputation is given the record the snapshot commits to.
    const verified = verifyImplementationClosure(snapshot().value, { ...roots, dsModule: dsModuleOf, nodeEntries: nodeEntries() });
    expect(verified.refusals).toEqual([]);
    expect(verified.ok).toBe(true);
    expect(verified.runtimeDigest).toBe(snapshot().value.runtimeDigest);
    expect(verified.adapters.map((entry) => entry.id)).toEqual(["Card", "DataTable", "Tabs", "Tag", "Tile"]);
    for (const adapter of verified.adapters) {
      expect(adapter.digest).toBe(contract(adapter.id).adapterDigest);
    }
  });

  it("reaches the DS component, Preact, Signals and the shared modules, not one bundle", () => {
    const roots = { packageDir: paths().packageRoot, repoRoot: paths().repoRoot };
    const runtime = runtimeClosure(roots);
    const adapter = adapterClosure(roots, "Card", dsModuleOf("Card"));
    // The runtime closure is the trusted island module and what it imports.
    expect(runtime.modules.map((module) => module.path)).toContain("src/runtime/islands.ts");
    expect(runtime.modules.some((module) => module.path.endsWith("src/runtime/dispatch.ts"))).toBe(true);
    expect(runtime.modules.some((module) => module.path.endsWith("src/checks.ts"))).toBe(true);
    // Preact, Signals and the DS module are recorded by package, path and digest.
    const packages = new Set([...runtime.packages, ...adapter.packages].map((entry) => entry.name));
    expect(packages.has("preact")).toBe(true);
    expect(packages.has("@preact/signals")).toBe(true);
    expect(adapter.modules.map((module) => module.path)).toContain("packages/components-preact/src/Card.tsx");
    for (const module of adapter.modules) {
      expect(module.digest).toMatch(/^sha256:[0-9a-f]{64}$/);
      expect(module.path.startsWith("/")).toBe(false);
    }
  });

  it("refuses to build when a digest no longer describes the bytes", async () => {
    const roots = { packageDir: paths().packageRoot, repoRoot: paths().repoRoot };
    const tampered = verifyImplementationClosure(snapshot().value, {
      ...roots,
      dsModule: dsModuleOf,
      nodeEntries: nodeEntries(),
      read: (path: string) => {
        const bytes = readFileSync(path);
        if (!path.endsWith("src/runtime/islands.ts")) return bytes;
        const copy = Uint8Array.from(bytes);
        copy[copy.length - 1] = (copy[copy.length - 1] as number) ^ 0x01;
        return copy;
      },
    });
    expect(tampered.ok).toBe(false);
    expect(tampered.refusals.map((item) => `${item.code} ${item.path}`)).toEqual(["IMPLEMENTATION_DIGEST_MISMATCH /runtimeDigest"]);

    // The exporter checks BEFORE it renders: a self-consistent snapshot that
    // lies about its runtime never reaches the HTML.
    const { snapshotDigestOf } = await import("../src/snapshot.js");
    const lie = clone(snapshot().value) as unknown as { runtimeDigest: string; snapshotDigest?: string } & JsonValue;
    lie.runtimeDigest = DIGEST;
    lie.snapshotDigest = snapshotDigestOf(lie as unknown as never);
    await expect(
      buildStandalone(fixture("dossier.demo.json") as unknown as JsonValue, {
        paths: paths(),
        assets: inventory(),
        snapshot: lie as unknown as never,
      }),
    ).rejects.toThrow(/IMPLEMENTATION_DIGEST_MISMATCH/);
  });
});

describe("P1-5 — one component identity, two accepted spellings (§1)", () => {
  it("accepts the logical ui:// id and normalises it in the plan and the manifest", () => {
    const dossier = clone(fixture("dossier.demo.json")) as unknown as ContractDossier & { [key: string]: JsonValue };
    const section = (dossier.sections as unknown as { component: string }[])[0]!;
    section.component = "ui://sentropic/components/Card";
    const result = validateDossier(dossier as unknown as never, { snapshot: snapshot().handle, assets: inventory() });
    expect(result.refusals).toEqual([]);
    expect(result.valid).toBe(true);
    expect(result.manifest?.components[0]).toEqual({ id: "Card", contractDigest: contract("Card").contractDigest });
  });

  it("refuses a resource id that does not derive from a component id", () => {
    const dossier = clone(fixture("dossier.demo.json")) as unknown as ContractDossier;
    (dossier.sections as unknown as { component: string }[])[0]!.component = "ui://sentropic/components/";
    const result = validateDossier(dossier as unknown as never, { snapshot: snapshot().handle, assets: inventory() });
    expect(result.refusals.map((item) => item.code)).toContain("COMPONENT_RESOURCE_ID_INVALID");
  });

  it("hydrates from the canonical id, and the published branch accepts both", async () => {
    const dossier = clone(fixture("dossier.demo.json")) as unknown as ContractDossier;
    (dossier.sections as unknown as { component: string }[])[0]!.component = "ui://sentropic/components/Card";
    const built = await buildStandalone(dossier as unknown as JsonValue, { paths: paths(), assets: inventory() });
    // The payload of every island carries the canonical id: the logical form is
    // resolved once, in the plan, and never re-derived in the browser.
    const payloads = built.html.match(/data-focus-init="[^"]*"/g) ?? [];
    expect(payloads.length).toBeGreaterThan(0);
    for (const payload of payloads) expect(payload).not.toContain("ui://sentropic/components/");
    expect(payloads.some((payload) => payload.includes("&quot;component&quot;:&quot;Card&quot;"))).toBe(true);
  });
});

describe("P1-7 — value sources are a closed set of alternatives (§6.3)", () => {
  function refusedWith(mutate: (section: { props: { on?: Record<string, JsonValue> } }) => void): string[] {
    const dossier = clone(fixture("dossier.demo.json")) as unknown as ContractDossier;
    mutate(dossier.sections[4] as unknown as { props: { on?: Record<string, JsonValue> } });
    const result = validateDossier(dossier as unknown as never, { snapshot: snapshot().handle, assets: inventory() });
    return result.refusals.map((item) => item.code);
  }

  it("refuses a literal source with no value member", () => {
    expect(
      refusedWith((section) => {
        section.props.on = { ...section.props.on, sort: { action: "sort", state: "sortOrder", value: { from: "literal" } } };
      }),
    ).toContain("ACTION_VALUE_SOURCE_INVALID");
  });

  it("refuses an unknown member, an unknown origin and an undeclared event field", () => {
    expect(
      refusedWith((section) => {
        section.props.on = { ...section.props.on, sort: { action: "sort", state: "sortOrder", value: { from: "event", field: "column", extra: 1 } } };
      }),
    ).toContain("ACTION_VALUE_SOURCE_INVALID");
    expect(
      refusedWith((section) => {
        section.props.on = { ...section.props.on, sort: { action: "sort", state: "sortOrder", value: { from: "payload" } } };
      }),
    ).toContain("ACTION_VALUE_SOURCE_INVALID");
    expect(
      refusedWith((section) => {
        section.props.on = { ...section.props.on, sort: { action: "sort", state: "sortOrder", value: { from: "event", field: "ghost" } } };
      }),
    ).toContain("ACTION_VALUE_SOURCE_INVALID");
  });

  it("refuses a source whose JCS schema differs from the destination signal", () => {
    // `sort` is permitted to write `sortOrder`, but the payload member it would
    // read is a string while the destination signal is an object: no identity.
    expect(
      refusedWith((section) => {
        section.props.on = { ...section.props.on, sort: { action: "sort", state: "sortOrder", value: { from: "event", field: "column" } } };
      }),
    ).toContain("ACTION_VALUE_SOURCE_INVALID");
  });
});

describe("P1-8 — assets are resolved, typed, digested and embedded offline (§7.3)", () => {
  it("permits an absent optional asset and resolves a present one", () => {
    const inventoryValue = inventory();
    const withImage = resolveAssets(contract("Tile"), illustratedSection(1), inventoryValue, "/sections/1", []);
    expect(withImage).toEqual([{ path: "/sections/1/props/values/image", assetId: "summary-image", mediaType: "image/png" }]);
    const withoutImage = resolveAssets(contract("Tile"), demoSection(1), inventoryValue, "/sections/1", []);
    expect(withoutImage).toEqual([]);
  });

  it("refuses an undeclared id, a media type the contract does not declare, and a non-closed reference", () => {
    const refusals: { code: string }[] = [];
    resolveAssets(contract("Tile"), illustratedSection(1), createInventory([]), "/sections/1", refusals as never);
    expect(refusals.map((item) => item.code)).toEqual(["COMPONENT_ASSET_INVALID"]);

    const bytes = new Uint8Array([1, 2, 3]);
    const gif: AssetInventory = createInventory([{ id: "summary-image", mediaType: "image/gif", digest: assetDigestOf(bytes), bytes }]);
    const typed: { code: string; detail: string }[] = [];
    resolveAssets(contract("Tile"), illustratedSection(1), gif, "/sections/1", typed as never);
    expect(typed[0]?.code).toBe("COMPONENT_ASSET_INVALID");
    expect(typed[0]?.detail).toContain("image/gif");

    const open = clone(illustratedSection(1)) as unknown as { props: { values: { image: JsonValue } } };
    open.props.values.image = { assetId: "summary-image", src: "https://example.test/x.png" };
    const extra: { code: string }[] = [];
    resolveAssets(contract("Tile"), open as unknown as ComponentSection, inventory(), "/sections/1", extra as never);
    expect(extra.map((item) => item.code)).toEqual(["COMPONENT_ASSET_INVALID"]);
  });

  it("verifies bytes at export time, and only the gate stays byte-blind", async () => {
    const bytes = new Uint8Array([1, 2, 3]);
    const lying = createInventory([{ id: "summary-image", mediaType: "image/png", digest: DIGEST, bytes }]);
    expect(verifyAssetBytes(lying)).toEqual({ ok: false, mismatched: ["summary-image"] });
    expect(verifyAssetBytes(inventory()).ok).toBe(true);
    // The committed record pins the real bytes of the committed file.
    expect(inventoryWitness(inventory()).ids).toEqual(["summary-image"]);

    await expect(
      buildStandalone(fixture("dossier.demo.json") as unknown as JsonValue, { paths: paths(), assets: lying }),
    ).rejects.toThrow(/asset bytes do not match the inventory digest: summary-image/);
  });

  it("embeds a real picture as a data: URL, with no network reference", async () => {
    const illustrated = clone(fixture("dossier.demo.json")) as unknown as { sections: { props: { values: { image: JsonValue } } }[] };
    illustrated.sections[1]!.props.values.image = { assetId: "summary-image" };
    const built = await buildStandalone(illustrated as unknown as JsonValue, { paths: paths(), assets: inventory() });
    expect(built.assets).toEqual(["summary-image"]);
    expect(built.html).toContain(`<img class="focus-tile__image" src="${assetDataUrl(inventory().get("summary-image") as never)}"`);
    expect(built.html).toContain("img-src data:");
    expect(built.html).not.toMatch(/src="(?:https?:)?\/\//);
  });
});

describe("P2-1 — runtime mutations evaluate every declared check (§7.2)", () => {
  function tabsState(): RuntimeState {
    const verdict = initialState(contract("Tabs"), demoSection(5));
    if (!verdict.ok) throw new Error(verdict.detail);
    return memory(verdict.values as { name: string; value: JsonValue }[]);
  }

  it("refuses Tabs index 7 on a two-panel instance and commits nothing", () => {
    const state = tabsState();
    const outcome = dispatchEvent({ contract: contract("Tabs"), section: demoSection(5), event: "tab-change", payload: 7, state });
    expect(outcome).toEqual({
      ok: false,
      code: "CHECK_FAILED",
      detail: "prospective /props/state/active: 7 is outside 0..1",
    });
    expect(state.get("active")).toBe(0);
  });

  it("still accepts an index the checks pass", () => {
    const state = tabsState();
    expect(dispatchEvent({ contract: contract("Tabs"), section: demoSection(5), event: "tab-change", payload: 1, state })).toEqual({
      ok: true,
      applied: ["set active"],
    });
    expect(state.get("active")).toBe(1);
  });
});

describe("P2-5 — the projection derives only from an admitted snapshot (§2.2)", () => {
  it("projects signals and events from the handle, not from the authoring table", () => {
    const projection = JSON.parse(clientContracts(snapshot().handle, ["Tabs"])) as { id: string; signals: unknown[]; events: unknown[] }[];
    expect(projection.map((entry) => entry.id)).toEqual(["Tabs"]);
    expect(projection[0]?.signals).toEqual(contract("Tabs").signals);
    expect(projection[0]?.events).toEqual(contract("Tabs").events);
    expect(clientContracts(snapshot().handle, ["Tabs"])).not.toContain("propsSchema");
    // The projection is read from the handle it was given: a handle that does
    // not carry the contract cannot produce one, whatever the authoring table says.
    const emptyHandle = { contracts: new Map() } as unknown as ReturnType<typeof snapshot>["handle"];
    expect(() => clientContracts(emptyHandle, ["Tabs"])).toThrow(/Tabs is not a contract of the admitted snapshot/);
  });

  it("accepts an admitted handle and builds the same bytes from either form", async () => {
    const dossier = fixture("dossier.demo.json") as unknown as JsonValue;
    const fromHandle = await buildStandalone(dossier, { paths: paths(), assets: inventory(), snapshot: snapshot().handle });
    const fromSnapshot = await buildStandalone(dossier, { paths: paths(), assets: inventory(), snapshot: snapshot().value });
    expect(fromHandle.html).toBe(fromSnapshot.html);
    expect(fromHandle.manifest.contractSnapshot.digest).toBe(snapshot().handle.digests.snapshot);
  });
});

describe("P2-6 — no synthesised default, no silent repair (§7.2)", () => {
  it("refuses an instance that carries no state instead of inventing one", () => {
    const section = clone(demoSection(5)) as unknown as { props: { state?: JsonValue } };
    delete section.props.state;
    expect(initialState(contract("Tabs"), section as unknown as ComponentSection)).toEqual({
      ok: false,
      code: "STATE_MISSING",
      detail: "Tabs declares 1 signal(s) and the instance carries no state",
    });
  });

  it("refuses a missing signal, an undeclared signal and a null the schema does not admit", () => {
    const table = clone(demoSection(4)) as unknown as { props: { state?: { [key: string]: JsonValue } } };
    table.props.state = { query: "" };
    expect(initialState(contract("DataTable"), table as unknown as ComponentSection)).toEqual({
      ok: false,
      code: "STATE_MISSING",
      detail: "signal sortOrder has no initial value",
    });

    const extra = clone(demoSection(4)) as unknown as { props: { state?: { [key: string]: JsonValue } } };
    extra.props.state = { query: "", sortOrder: { column: "Option", direction: "asc" }, ghost: 1 };
    expect(initialState(contract("DataTable"), extra as unknown as ComponentSection)).toEqual({
      ok: false,
      code: "STATE_UNKNOWN",
      detail: "ghost is not a declared signal of DataTable",
    });

    // An explicit null is kept as null and judged, never replaced by a default.
    const explicit: { props: { state?: { [key: string]: JsonValue } } } = { props: { state: { active: null } } };
    expect(initialState(contract("Tabs"), explicit as unknown as ComponentSection)).toEqual({
      ok: false,
      code: "STATE_INVALID",
      detail: "/state/active expected a finite number",
    });
  });

  it("returns the declared values verbatim, including an empty string", () => {
    const verdict = initialState(contract("DataTable"), demoSection(4));
    expect(verdict).toEqual({
      ok: true,
      values: [
        { name: "query", value: "" },
        { name: "sortOrder", value: { column: "Option", direction: "asc" } },
      ],
    });
  });
});

describe("P2-7 — islands keep slot text and every instance is an anchor target (§5)", () => {
  let built: BuildResult;

  beforeAll(async () => {
    built = await buildStandalone(fixture("dossier.demo.json") as unknown as JsonValue, { paths: paths(), assets: inventory() });
  });

  it("keeps a nested Tag reachable and a root article carrying exactly one target", () => {
    // A nested instance has no <article> of its own, so its adapter writes it.
    expect(built.html).toContain('id="anchor-tag-risk"');
    expect(built.html).toContain('id="anchor-card-decision"');
    const ids = built.html.match(/id="anchor-[^"]+"/g) ?? [];
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).toHaveLength(built.anchors.length);
  });

  it("renders the text of a slot instead of dropping it", () => {
    const body = (clone(fixture("dossier.demo.json")) as unknown as { sections: { slots?: { body?: unknown[] } }[] }).sections[0]?.slots?.body ?? [];
    const text = body.find((child) => typeof child === "string");
    expect(typeof text).toBe("string");
    expect(built.html).toContain(text as string);
  });
});

describe("P2-9 — the YAML export quotes and escapes every string (§6.4)", () => {
  it("round-trips through an independent parser (see tests/comments.test.ts for the unit level)", async () => {
    const { CommentStore } = await import("../src/comments.js");
    const store = new CommentStore({ anchors: ["card-decision"], clock: () => "2024-01-01T00:00:00.000Z" });
    store.add({ anchor: "card-decision", body: "  espaces  " });
    store.add({ anchor: "card-decision", body: "42" });
    store.add({ anchor: "card-decision", body: "ligne\nsuivante" });
    const { parse } = (await import("yaml")) as { parse: (text: string) => unknown };
    expect(parse(store.toYaml())).toEqual(JSON.parse(store.toJson()));
    expect(store.toYaml().startsWith('"format": "focus-comments/v1"')).toBe(true);
  });
});

describe("P2-10 — comment export is gesture-checked (§6.4)", () => {
  const commentsContract: Contract = {
    id: "Comments",
    contractDigest: DIGEST,
    adapterDigest: DIGEST,
    status: "admissible-with-actions",
    reason: "Comment export descriptor",
    propsSchema: { type: "object", additionalProperties: false, properties: {}, required: [] },
    events: [
      {
        name: "export",
        payloadSchema: { type: "object", additionalProperties: false, properties: {}, required: [] },
        actions: [{ action: "exportComments", format: "json" }],
      },
    ],
  };
  const section = {
    kind: "component",
    id: "comments-anchor",
    component: "Comments",
    contractDigest: DIGEST,
    props: { values: {}, on: { export: { action: "exportComments", format: "json" } } },
  } as unknown as ComponentSection;

  it("refuses the descriptor without a trusted activation and calls no export", () => {
    let calls = 0;
    const outcome = dispatchEvent({
      contract: commentsContract,
      section,
      event: "export",
      payload: {},
      state: memory([]),
      hooks: { exportComments: () => void (calls += 1) },
    });
    expect(outcome).toEqual({
      ok: false,
      code: "ACTION_GESTURE_REQUIRED",
      detail: "exportComments json needs a trusted user activation",
    });
    expect(calls).toBe(0);
  });

  it("exports once the descriptor carries a trusted gesture", () => {
    const formats: string[] = [];
    const outcome = dispatchEvent({
      contract: commentsContract,
      section,
      event: "export",
      payload: {},
      state: memory([]),
      hooks: { exportComments: (format) => formats.push(format) },
      gesture: { isTrusted: true },
    });
    expect(outcome).toEqual({ ok: true, applied: ["exportComments json"] });
    expect(formats).toEqual(["json"]);
  });

  it("wires the same routine behind the panel buttons of the artifact", async () => {
    const built = await buildStandalone(fixture("dossier.demo.json") as unknown as JsonValue, { paths: paths(), assets: inventory() });
    // Two buttons, one per format, and the status line the routine writes to.
    expect(built.html).toContain(
      `<button type="button" class="focus-comments__button focus-comments__button--secondary" data-focus-comment-export="json">Exporter en JSON</button>`,
    );
    expect(built.html).toContain(`data-focus-comment-export="yaml"`);
    expect(built.html).toContain("data-focus-comment-status");
  });
});
