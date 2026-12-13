/**
 * One global anchor index (P1-3, rules R1–R6 of the design).
 *
 * Two properties carry the identity model: a collision refuses before any
 * reference resolution, and identity is the id itself, never the structural
 * path, so a component that moves between slots keeps its identity.
 */

import { describe, expect, it } from "vitest";
import { buildAnchorIndex, diffIdentities, validateDossier } from "../src/validate/index.js";
import type { ContractDossier } from "../src/types.js";
import { clone, fixture, snapshot } from "./helpers.js";

function ids(dossier: ContractDossier): string[] {
  return buildAnchorIndex(dossier).anchors.map((anchor) => anchor.id);
}

function gate(dossier: ContractDossier, previous?: ContractDossier) {
  return validateDossier(dossier as unknown as never, {
    snapshot: snapshot().handle,
    ...(previous === undefined ? {} : { previous }),
  });
}

describe("global anchor index", () => {
  it("covers roots and nested components in document order", () => {
    const dossier = fixture("dossier.demo.json");
    const index = buildAnchorIndex(dossier);
    expect(index.collisions).toEqual([]);
    expect(index.anchors.map((anchor) => `${anchor.id} ${anchor.path}`)).toEqual([
      "card-decision /sections/0",
      "tag-risk /sections/0/slots/body/1",
      "tag-status /sections/0/slots/body/2",
      "tile-coverage /sections/1",
      "tile-weight /sections/2",
      "tile-latency /sections/3",
      "datatable-options /sections/4",
      "tabs-evidence /sections/5",
      "card-conformite /sections/5/slots/panels/0",
      "card-performance /sections/5/slots/panels/1",
    ]);
    expect(new Set(ids(dossier)).size).toBe(10);
  });

  it("refuses a duplicate id at the second occurrence, before resolution", () => {
    const dossier = clone(fixture("dossier.demo.json"));
    const nested = (dossier.sections[5] as unknown as { slots: { panels: { id: string }[] } }).slots.panels[0]!;
    nested.id = "card-decision";
    const index = buildAnchorIndex(dossier);
    expect(index.collisions).toEqual([
      {
        code: "ANCHOR_COLLISION",
        path: "/sections/5/slots/panels/0",
        detail: 'anchor "card-decision" is already declared at /sections/0',
      },
    ]);
    // Both occurrences stay listed: the index never resolves away a collision.
    expect(index.anchors.filter((anchor) => anchor.id === "card-decision")).toHaveLength(2);
    expect(gate(dossier).refusals.map((refusal) => refusal.code)).toEqual(["ANCHOR_COLLISION"]);
  });

  it("reports the collision even when the duplicated instance cannot resolve", () => {
    const dossier = clone(fixture("dossier.demo.json"));
    const nested = dossier.sections[1] as unknown as { id: string; component: string };
    nested.id = "card-decision";
    nested.component = "Unknown";
    const codes = gate(dossier).refusals.map((refusal) => refusal.code);
    expect(codes).toContain("ANCHOR_COLLISION");
    expect(codes).toContain("COMPONENT_UNKNOWN");
  });

  it("never treats an id inside props, or on a text node, as an anchor", () => {
    const dossier = clone(fixture("dossier.demo.json"));
    const card = dossier.sections[0] as unknown as {
      props: { values: Record<string, unknown> };
      slots: { body: Record<string, unknown>[] };
    };
    card.props.values.rows = [{ id: "row-id", label: "not an anchor" }];
    card.slots.body[0] = { kind: "text", text: "texte", id: "text-id" };
    const index = buildAnchorIndex(dossier);
    expect(index.anchors).toHaveLength(10);
    expect(index.anchors.map((anchor) => anchor.id)).not.toContain("row-id");
    expect(index.anchors.map((anchor) => anchor.id)).not.toContain("text-id");
  });

  it("refuses an empty or malformed anchor id", () => {
    const dossier = clone(fixture("dossier.demo.json"));
    (dossier.sections[1] as unknown as { id: string }).id = "9 starts with a digit";
    expect(gate(dossier).refusals.map((refusal) => `${refusal.code} ${refusal.path}`)).toContain(
      "SECTION_ID_INVALID /sections/1",
    );
  });
});

describe("identity across revisions (R1–R6)", () => {
  it("keeps identity when a component moves between slots", () => {
    const before = fixture("dossier.demo.json");
    const after = clone(before);
    const body = (after.sections[0] as unknown as { slots: { body: { id: string }[] } }).slots.body;
    const moved = body.splice(1, 1)[0]!;
    body.push(moved);
    expect(moved.id).toBe("tag-risk");
    const delta = diffIdentities(before, after);
    expect(delta.added).toEqual([]);
    expect(delta.removed).toEqual([]);
    expect(delta.retyped).toEqual([]);
    // Two moves, not one: moving tag-risk to the end shifts tag-status up.
    expect(delta.moved).toEqual([
      { id: "tag-risk", fromPath: "/sections/0/slots/body/1", toPath: "/sections/0/slots/body/2" },
      { id: "tag-status", fromPath: "/sections/0/slots/body/2", toPath: "/sections/0/slots/body/1" },
    ]);
    expect(gate(after, before).refusals).toEqual([]);
  });

  it("refuses an id that changes component kind", () => {
    const before = fixture("dossier.demo.json");
    const after = clone(before);
    const panels = (after.sections[5] as unknown as { slots: { panels: Record<string, unknown>[] } }).slots.panels;
    const card = panels[0];
    if (card === undefined) throw new Error("the demo must nest a Card in the Tabs panels");
    (card as unknown as { component: string }).component = "Tile";
    (card as unknown as { contractDigest: string }).contractDigest = snapshot().handle.contracts.get("Tile")!.contractDigest;
    delete (card as unknown as { slots?: unknown }).slots;
    const values = (card as unknown as { props: { values: Record<string, unknown> } }).props.values;
    delete values.subtitle;
    values.description = "résumé";
    const result = gate(after, before);
    expect(result.refusals.map((refusal) => `${refusal.code} ${refusal.detail}`)).toEqual([
      'ANCHOR_ID_MOVED_KIND anchor "card-conformite" moved from Card to Tile',
    ]);
    expect(result.identity?.retyped).toEqual([{ id: "card-conformite", from: "Card", to: "Tile" }]);
  });

  it("reports added and removed anchors, sorted", () => {
    const before = fixture("dossier.demo.json");
    const after = clone(before);
    after.sections.pop();
    const delta = diffIdentities(before, after);
    expect(delta.removed).toEqual(["card-conformite", "card-performance", "tabs-evidence"]);
    expect(delta.added).toEqual([]);
  });
});
