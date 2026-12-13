/**
 * The gate: acceptance of the demo dossier and one exact refusal per negative
 * fixture, plus every bounds and action rule the round-2 brief requires
 * (P1-6, P1-8). Diagnostics are compared by code and path, never by prose.
 */

import { describe, expect, it } from "vitest";
import { HOST_LIMITS, PROTOCOL_LIMITS } from "../src/types.js";
import type { ContractDossier } from "../src/types.js";
import type { ValidateOptions } from "../src/validate/index.js";
import { validateDossier } from "../src/validate/index.js";
import { clone, fixture, snapshot } from "./helpers.js";

function gate(dossier: ContractDossier, options: Partial<ValidateOptions> = {}) {
  return validateDossier(dossier as unknown as never, { snapshot: snapshot().handle, ...options });
}

function only(dossier: ContractDossier) {
  const result = gate(dossier);
  expect(result.valid).toBe(false);
  expect(result.refusals.map((item) => `${item.code} ${item.path}`)).toHaveLength(1);
  return result.refusals[0]!;
}

describe("the demo dossier is admitted", () => {
  it("validates with no refusal", () => {
    const result = gate(fixture("dossier.demo.json"));
    expect(result.refusals).toEqual([]);
    expect(result.valid).toBe(true);
  });

  it("reports the shape of the tree", () => {
    const result = gate(fixture("dossier.demo.json"));
    expect(result.stats.instances).toBe(10);
    expect(result.stats.depth).toBe(2);
    expect(result.preserved).toEqual([]);
    expect(result.anchors.map((anchor) => anchor.id)).toEqual([
      "card-decision",
      "tag-risk",
      "tag-status",
      "tile-coverage",
      "tile-weight",
      "tile-latency",
      "datatable-options",
      "tabs-evidence",
      "card-conformite",
      "card-performance",
    ]);
  });

  it("projects a manifest of id and digest pairs, deduplicated, with no schema (P1-8)", () => {
    const manifest = gate(fixture("dossier.demo.json")).manifest;
    expect(manifest).not.toBeNull();
    expect(manifest!.components.map((entry) => entry.id)).toEqual(["Card", "DataTable", "Tabs", "Tag", "Tile"]);
    for (const entry of manifest!.components) {
      expect(Object.keys(entry).sort()).toEqual(["contractDigest", "id"]);
      expect(entry.contractDigest).toBe(snapshot().handle.contracts.get(entry.id)!.contractDigest);
    }
    expect(manifest!.contractSnapshot).toEqual(snapshot().handle.ref);
    // Ten instances, four Cards and two Tags: the manifest still names five pairs.
    expect(manifest!.components).toHaveLength(5);
  });

  it("is byte-deterministic across two runs", () => {
    const first = gate(fixture("dossier.demo.json"));
    const second = gate(fixture("dossier.demo.json"));
    expect(JSON.stringify(first.refusals)).toBe(JSON.stringify(second.refusals));
    expect(JSON.stringify(first.manifest)).toBe(JSON.stringify(second.manifest));
  });
});

describe("negative fixtures: one mutation, one stable refusal", () => {
  it("refuses a prop value outside the closed schema", () => {
    const refusal = only(fixture("negative-prop.json"));
    expect(refusal.code).toBe("COMPONENT_PROP_INVALID");
    expect(refusal.path).toBe("/sections/0/slots/body/1/props/values/size");
  });

  it("refuses a slot the contract never declares", () => {
    const refusal = only(fixture("negative-slot.json"));
    expect(refusal.code).toBe("COMPONENT_SLOT_UNKNOWN");
    expect(refusal.path).toBe("/sections/1/slots/footnote");
  });

  it("refuses a real digest pinned on the wrong component", () => {
    const refusal = only(fixture("negative-digest.json"));
    expect(refusal.code).toBe("COMPONENT_CONTRACT_MISMATCH");
    expect(refusal.path).toBe("/sections/4/contractDigest");
  });

  it("refuses depth 9 and admits depth 8", () => {
    const refusal = only(fixture("negative-depth.json"));
    expect(refusal.code).toBe("LIMIT_SECTION_DEPTH");
    expect(refusal.path).toBe("/sections/6/slots/body/0/slots/body/0/slots/body/0/slots/body/0/slots/body/0/slots/body/0/slots/body/0/slots/body/0");
    expect(HOST_LIMITS.componentDepth).toBe(8);

    // Drop the ninth Card: the same chain, one level shorter.
    const eight = clone(fixture("negative-depth.json"));
    let node = eight.sections[6] as unknown as { slots: { body: { slots?: { body: unknown[] } }[] } };
    for (let level = 1; level < 8; level += 1) {
      node = node.slots.body[0] as unknown as { slots: { body: { slots?: { body: unknown[] } }[] } };
    }
    node.slots.body = [{ kind: "text", text: "Fin de chaîne." } as never];
    const result = gate(eight);
    expect(result.refusals).toEqual([]);
    expect(result.stats.depth).toBe(8);
  });

  it("keeps the same diagnostic for the same input twice", () => {
    for (const name of ["negative-prop.json", "negative-slot.json", "negative-digest.json", "negative-depth.json"]) {
      const first = gate(fixture(name)).refusals;
      const second = gate(fixture(name)).refusals;
      expect(JSON.stringify(first)).toBe(JSON.stringify(second));
      expect(first).toHaveLength(1);
    }
  });
});

describe("declarative props only (P1-6 / OD1)", () => {
  it("refuses callbacks, render functions and raw HTML with one code", () => {
    for (const key of ["onClick", "onSort", "render", "children", "innerHTML", "dangerouslySetInnerHTML", "html"]) {
      const dossier = clone(fixture("dossier.demo.json"));
      (dossier.sections[0] as unknown as { props: { values: Record<string, unknown> } }).props.values[key] = () => null;
      const codes = gate(dossier).refusals.map((refusal) => refusal.code);
      expect(codes).toContain("COMPONENT_CODE_PROP_FORBIDDEN");
      expect(gate(dossier).refusals.map((refusal) => refusal.path)).toContain(`/sections/0/props/values/${key}`);
    }
  });

  it("refuses an undeclared prop", () => {
    const dossier = clone(fixture("dossier.demo.json"));
    (dossier.sections[1] as unknown as { props: { values: Record<string, unknown> } }).props.values.density = "compact";
    expect(gate(dossier).refusals.map((refusal) => `${refusal.code} ${refusal.path}`)).toEqual([
      "COMPONENT_PROP_UNKNOWN /sections/1/props/values/density",
    ]);
  });

  it("refuses a remote URL anywhere in the props", () => {
    const dossier = clone(fixture("dossier.demo.json"));
    // A prop whose value is a remote reference is refused; prose that merely
    // mentions a URL stays text and is rendered as text, never as an attribute.
    (dossier.sections[1] as unknown as { props: { values: Record<string, unknown> } }).props.values.description = "https://example.com/x";
    expect(gate(dossier).refusals.map((refusal) => `${refusal.code} ${refusal.path}`)).toEqual([
      "COMPONENT_REMOTE_RESOURCE_FORBIDDEN /sections/1/props/values/description",
    ]);

    const protocolRelative = clone(fixture("dossier.demo.json"));
    (protocolRelative.sections[1] as unknown as { props: { values: Record<string, unknown> } }).props.values.description = "//example.com/x";
    expect(gate(protocolRelative).refusals.map((refusal) => refusal.code)).toContain("COMPONENT_REMOTE_RESOURCE_FORBIDDEN");
  });

  it("refuses an unknown component", () => {
    const dossier = clone(fixture("dossier.demo.json"));
    (dossier.sections[1] as unknown as { component: string }).component = "Unknown";
    expect(gate(dossier).refusals.map((refusal) => refusal.code)).toContain("COMPONENT_UNKNOWN");
  });

  it("refuses an event the contract never declares", () => {
    const dossier = clone(fixture("dossier.demo.json"));
    (dossier.sections[4] as unknown as { props: { on: Record<string, unknown> } }).props.on.click = { action: "sort", state: "sortOrder", value: { from: "event" } };
    expect(gate(dossier).refusals.map((refusal) => `${refusal.code} ${refusal.path}`)).toContain("EVENT_UNKNOWN /sections/4/props/on/click");
  });

  it("refuses an action the event does not permit", () => {
    const dossier = clone(fixture("dossier.demo.json"));
    (dossier.sections[4] as unknown as { props: { on: Record<string, unknown> } }).props.on.sort = { action: "exportComments", format: "json" };
    expect(gate(dossier).refusals.map((refusal) => refusal.code)).toEqual(["ACTION_NOT_PERMITTED"]);
  });

  it("refuses a code value in place of an action descriptor", () => {
    const dossier = clone(fixture("dossier.demo.json"));
    (dossier.sections[4] as unknown as { props: { on: Record<string, unknown> } }).props.on.sort = "sortRows()";
    expect(gate(dossier).refusals.map((refusal) => refusal.code)).toContain("ACTION_FORBIDDEN");
  });

  it("refuses an action whose payload and destination schemas differ", () => {
    const dossier = clone(fixture("dossier.demo.json"));
    (dossier.sections[4] as unknown as { props: { on: Record<string, unknown> } }).props.on.sort = {
      action: "sort",
      state: "sortOrder",
      value: { from: "state", name: "query" },
    };
    expect(gate(dossier).refusals.map((refusal) => refusal.code)).toEqual(["ACTION_VALUE_SOURCE_INVALID"]);
  });

  it("refuses a missing initial signal and an unknown signal", () => {
    const missing = clone(fixture("dossier.demo.json"));
    delete (missing.sections[5] as unknown as { props: { state?: unknown } }).props.state;
    expect(gate(missing).refusals.map((refusal) => `${refusal.code} ${refusal.path}`)).toContain("STATE_MISSING /sections/5/props/state");

    const unknown = clone(fixture("dossier.demo.json"));
    (unknown.sections[5] as unknown as { props: { state: Record<string, unknown> } }).props.state.open = true;
    expect(gate(unknown).refusals.map((refusal) => `${refusal.code} ${refusal.path}`)).toContain("STATE_UNKNOWN /sections/5/props/state/open");
  });

  it("requires an accessible name on an interactive component", () => {
    const dossier = clone(fixture("dossier.demo.json"));
    delete (dossier.sections[5] as unknown as { accessibleName?: string }).accessibleName;
    expect(gate(dossier).refusals.map((refusal) => `${refusal.code} ${refusal.path}`)).toContain("SECTION_ACCESSIBLE_NAME_INVALID /sections/5");
  });
});

describe("bounds and volume (P1-8)", () => {
  it("refuses slot text over the host limit", () => {
    const dossier = clone(fixture("dossier.demo.json"));
    (dossier.sections[0] as unknown as { slots: { body: { text: string }[] } }).slots.body[0]!.text = "a".repeat(HOST_LIMITS.slotText + 1);
    expect(gate(dossier).refusals.map((refusal) => refusal.code)).toEqual(["LIMIT_SLOT_TEXT"]);
  });

  it("refuses props over the volume budget", () => {
    const dossier = clone(fixture("dossier.demo.json"));
    const table = dossier.sections[4] as unknown as { props: { values: { rows: string[][] } } };
    table.props.values.rows = Array.from({ length: 300 }, () => ["a".repeat(1000), "b".repeat(1000), "c", "d"]);
    const codes = gate(dossier).refusals.map((refusal) => refusal.code);
    expect(codes).toContain("LIMIT_PROPS_VOLUME");
  });

  it("refuses too many items in one array", () => {
    const dossier = clone(fixture("dossier.demo.json"));
    const table = dossier.sections[4] as unknown as { props: { values: { rows: string[][] } } };
    table.props.values.rows = Array.from({ length: HOST_LIMITS.dataItems + 1 }, () => ["a", "b", "c", "d"]);
    expect(gate(dossier).refusals.map((refusal) => refusal.code)).toContain("LIMIT_DATA_ITEMS");
  });

  it("refuses more slot children than the host profile allows", () => {
    const dossier = clone(fixture("dossier.demo.json"));
    const card = dossier.sections[0] as unknown as { slots: { body: unknown[] } };
    while (card.slots.body.length < HOST_LIMITS.slotChildren + 1) card.slots.body.push({ kind: "text", text: "x" } as never);
    const codes = gate(dossier).refusals.map((refusal) => refusal.code);
    expect(codes).toContain("LIMIT_CHILDREN_PER_SLOT");
  });

  it("refuses more instances than the host profile allows", () => {
    const result = gate(fixture("dossier.demo.json"), { limits: { ...HOST_LIMITS, componentInstances: 3 } });
    expect(result.valid).toBe(false);
    expect(result.refusals.map((refusal) => refusal.code)).toContain("LIMIT_COMPONENT_INSTANCES");
  });

  it("never refuses for artifact size: the exporter measures, the gate does not cap (OD2)", () => {
    expect(PROTOCOL_LIMITS.standaloneHtmlBytes).toBeNull();
    expect(HOST_LIMITS).not.toHaveProperty("htmlBytes");
  });
});
