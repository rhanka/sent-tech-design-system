import { expect, it, vi } from "vitest";
import { createStudioView, type Candidate, type StudioProps } from "../../src/studio";

const pair = { rowId: "pair", leftId: "A", rightId: "B" };
const dataset = { id: "atlas", label: "Atlas", revision: "1" };

function review(items: Candidate[], props: Partial<StudioProps> = {}) {
  return createStudioView({ dataset: { ...dataset, queue: { items, total: items.length } }, ...props }, "ReconciliationView");
}

function widgets(root: any): any[] {
  return root ? [root, ...(root.children ?? []).flatMap(widgets)] : [];
}

function labels(root: any) {
  return widgets(root).map(w => w.label).filter(Boolean);
}

it("separates raw linkage from missing probability, grades and observation scores", () => {
  const view = review([{ ...pair, score: 1, probability: null, grade: null, reasons: ["Alias only"],
    observations: [{ id: "O1", score: null }, { id: "O2", score: null }] }]);
  const evidence = labels(view.snapshot.right);
  expect(evidence).toEqual(expect.arrayContaining(["Linkage score · 1", "Probability · Not available",
    "Grade · Not supplied", "Alias only", "O1 · Unscored", "O2 · Unscored"]));
  expect(evidence.join(" ")).not.toMatch(/%|Verified|Supported|Tentative|Unknown/);
  view.destroy();
});

it("shows supplied reliability with a symbol and preserves zero scores", () => {
  const view = review([{ ...pair, score: 0, grade: "tentative", probability: 0.72, reasons: ["Two alternatives"] }]);
  expect(labels(view.snapshot.right)).toEqual(expect.arrayContaining(
    ["Linkage score · 0", "Probability · 72%", "? Tentative", "Two alternatives"]));
  view.destroy();
});

it("shows unknown for a supplied grade with no mapping", () => {
  const view = review([{ ...pair, grade: "high" as Candidate["grade"] }]);
  expect(labels(view.snapshot.right)).toContain("— Unknown");
  expect(labels(view.snapshot.right)).not.toContain("Grade · Not supplied");
  view.destroy();
});

it("keeps ambiguous links in supplied order with no default selection and pair-specific citations", () => {
  const pairs = [["R8", "G9"], ["R3", "G7"], ["R8", "G7"], ["R3", "G9"]];
  const decide = vi.fn();
  const view = review(pairs.map(([leftId, rightId], i) => ({
    leftId, rightId, rowId: String(i), ambiguousGroup: "Crossing", evidence_refs: ["ref-" + i],
  })), { review: { authorized: true, decide } });
  const choices = widgets(view.snapshot.left).filter(w => w.kind === "button" && w.label.includes("↔"));
  expect(choices.map(w => w.label)).toEqual(pairs.map(ids => ids.join(" ↔ ")));
  expect(choices.every(w => w.pressed === false)).toBe(true);
  expect(view.snapshot.model.comparison.active).toBeUndefined();
  choices[2].run();
  const table = widgets(view.snapshot.main).find(w => w.kind === "table");
  expect(table.rows).toEqual([["R8", "G7", "ref-2"]]);
  expect(labels(view.snapshot.right).join(" ")).not.toContain("Missing entity");
  expect(labels(view.snapshot.right).join(" ")).not.toMatch(/Accept|Reject/);
  expect(view.snapshot.model.decision.submit).toBeNull();
  expect(decide).not.toHaveBeenCalled();
  view.destroy();
});

function button(root: any, label: string) {
  return widgets(root).find(w => w.kind === "button" && w.label === label);
}

it.each(["accept", "reject"] as const)("gates %s and leaves both the verdict and refresh to the host", async verdict => {
  const decide = vi.fn(async () => ({ stale: true }));
  const offline = review([pair], { review: { authorized: false, decide } });
  expect(labels(offline.snapshot.right).join(" ")).not.toMatch(/Accept|Reject/);
  offline.destroy();
  const view = review([pair], { review: { authorized: true, decide } });
  const action = button(view.snapshot.right, verdict === "accept" ? "Accept" : "Reject");
  action.run();
  action.run();
  expect(decide).toHaveBeenCalledTimes(1);
  expect(decide).toHaveBeenCalledWith({ leftId: "A", rightId: "B", verdict }, expect.any(AbortSignal));
  await vi.waitFor(() => expect(labels(view.snapshot.right)).toContain("Stale candidates"));
  expect(labels(view.snapshot.right).join(" ")).not.toMatch(/Accept|Reject/);
  expect(view.snapshot.model.comparison.active).toEqual({ rowId: "pair", leftId: "A", rightId: "B" });
  view.destroy();
});

it.each([true, false])("preserves pending decisions only while authorization stays in place (%s)", async authorized => {
  const decide = vi.fn<NonNullable<StudioProps["review"]>["decide"]>().mockResolvedValue({ stale: true });
  const view = review([pair], { review: { authorized: true, decide } });
  const request = view.snapshot.model.decision.submit("accept");
  const replacement = vi.fn();
  // Same dataset OBJECT: only the authorization changes here. A new object
  // would supersede the pending decision regardless of authorization.
  view.controller.update({ dataset: view.snapshot.model.dataset, review: { authorized, decide: replacement } });
  expect(decide.mock.calls[0][1].aborted).toBe(!authorized);
  expect(view.snapshot.model.decision.pending).toBe(authorized);
  await request;
  expect(view.snapshot.model.decision.stale).toBe(authorized);
  expect(replacement).not.toHaveBeenCalled();
  view.destroy();
});

it("downloads the full scope unchanged, opts into eligible evolution and never saves a refusal", async () => {
  const bytes = new Uint8Array([0, 255, 17]);
  const save = vi.fn();
  const exportOntology = vi.fn<NonNullable<StudioProps["download"]>["exportOntology"]>().mockResolvedValue({ bytes });
  const download = { scope: "All sources", omissions: ["Notes omitted"], evolutionEligible: true, exportOntology, save };
  const view = createStudioView({ dataset, download });
  const checkbox = () => widgets(view.snapshot.header).find(w => w.kind === "checkbox");
  const run = () => button(view.snapshot.header, "Download ontology").run();
  expect(checkbox()).toMatchObject({ label: "Include evolution graph", checked: false });
  expect(labels(view.snapshot.header)).toContain("All sources · Notes omitted");
  await run();
  expect(labels(view.snapshot.header)).toContain("Download started");
  checkbox().run(true);
  await run();
  expect(exportOntology.mock.calls.map(([flag]) => flag)).toEqual([false, true]);
  expect(save).toHaveBeenCalledTimes(2);
  expect(save.mock.calls[0][0]).toBe(bytes);
  expect(save.mock.calls[1][0]).toBe(bytes);
  exportOntology.mockResolvedValueOnce({ refusal: "Scope changed" });
  await run();
  expect(labels(view.snapshot.header)).toContain("Scope changed");
  expect(save).toHaveBeenCalledTimes(2);
  view.controller.update({ dataset, download: { ...download, evolutionEligible: false } });
  expect(checkbox()).toBeUndefined();
  await run();
  expect(exportOntology).toHaveBeenLastCalledWith(false, expect.any(AbortSignal));
  view.destroy();
});

it("keeps the download opt-in and pending request across equivalent capability objects", async () => {
  const bytes = new Uint8Array([8]);
  const save = vi.fn();
  const exportOntology = vi.fn(async (_include: boolean, _signal: AbortSignal) => ({ bytes }));
  const download = { scope: "Atlas", evolutionEligible: true, save, exportOntology };
  const view = createStudioView({ dataset, download });
  const checkbox = () => widgets(view.snapshot.header).find(w => w.kind === "checkbox");
  const run = () => button(view.snapshot.header, "Download ontology").run();
  checkbox().run(true);
  const request = run();
  const replacement = { ...download, save: vi.fn(), exportOntology: vi.fn(async () => ({ bytes })) };
  view.controller.update({ dataset, download: replacement });
  expect(checkbox()).toMatchObject({ checked: true, disabled: true });
  await request;
  expect(exportOntology).toHaveBeenCalledWith(true, expect.any(AbortSignal));
  expect(exportOntology.mock.calls[0][1].aborted).toBe(false);
  expect(save).toHaveBeenCalledWith(bytes);
  expect(checkbox()).toMatchObject({ checked: true, disabled: false });
  await run();
  expect(replacement.exportOntology).toHaveBeenCalledWith(true, expect.any(AbortSignal));
  expect(replacement.save).toHaveBeenCalledWith(bytes);
  view.destroy();
});

it("reports malformed export bytes and errors while saving", async () => {
  const save = vi.fn(() => { throw new Error("Save failed"); });
  const exportOntology = vi.fn<NonNullable<StudioProps["download"]>["exportOntology"]>();
  exportOntology.mockResolvedValueOnce({} as { bytes: Uint8Array });
  exportOntology.mockResolvedValueOnce({ bytes: new Uint8Array([8]) });
  const view = createStudioView({ dataset, download: { scope: "Atlas", save, exportOntology } });
  const run = () => button(view.snapshot.header, "Download ontology").run();
  await run();
  expect(labels(view.snapshot.header)).toContain("Download failed");
  expect(save).not.toHaveBeenCalled();
  await run();
  expect(labels(view.snapshot.header)).toContain("Download failed");
  expect(save).toHaveBeenCalledTimes(1);
  view.destroy();
});

it("discards pending bytes after the download capability is revoked", async () => {
  const save = vi.fn();
  const exportOntology = vi.fn(async (_flag: boolean, _signal: AbortSignal) => ({ bytes: new Uint8Array([8]) }));
  const view = createStudioView({ dataset, download: { scope: "Atlas", save, exportOntology } });
  const request = button(view.snapshot.header, "Download ontology").run();
  view.controller.update({ dataset });
  await request;
  expect(exportOntology.mock.calls[0][1].aborted).toBe(true);
  expect(save).not.toHaveBeenCalled();
  expect(button(view.snapshot.header, "Download ontology")).toBeUndefined();
  view.destroy();
});

it("distinguishes incomplete inventories from a proven empty comparison independently of the queue", () => {
  for (const coverage of ["partial", "unknown", "complete"] as const) {
    const comparisonSummary = { coverage, items: [], total: coverage === "complete" ? undefined : 0,
      reason: coverage === "complete" ? undefined : "Inventory pending" };
    const view = createStudioView({ dataset: { ...dataset, comparisonSummary } }, "ReconciliationView");
    const summary = labels(view.snapshot.main).join(" ");
    if (coverage === "complete") expect(summary).toContain("Gaps · 0");
    else {
      expect(summary).toContain("— Unknown");
      expect(summary).toContain("Inventory pending");
      expect(summary).not.toContain("0");
    }
    view.destroy();
  }
});

it("keeps a retarget on one row, peers side by side and opens the exact finding", () => {
  const onInspectFinding = vi.fn();
  const comparisonSummary = { coverage: "complete" as const, total: 2, items: [
    { findingId: "f-2", change: "Retarget", before: "D1 —R2→ B0", after: "D1 —R2→ B1", grade: "verified" as const },
    { findingId: "f-9", change: "Difference", left: "Amber", right: "Gold", grade: "tentative" as const },
  ] };
  const view = createStudioView({ dataset: { ...dataset, comparisonSummary }, onInspectFinding }, "ReconciliationView");
  const tables = widgets(view.snapshot.main).filter(w => w.kind === "table");
  expect(tables).toHaveLength(2);
  const [revision, peers] = tables;
  expect(revision.headers).toContain("Before");
  expect(revision.rows).toEqual([[expect.anything(), "Retarget", "D1 —R2→ B0", "D1 —R2→ B1", "✓ Verified"]]);
  expect(peers.headers).toEqual(["Finding", "Change", "Left", "Right", "Grade"]);
  expect(peers.rows).toEqual([[expect.anything(), "Difference", "Amber", "Gold", "? Tentative"]]);
  expect(JSON.stringify(peers)).not.toMatch(/→|before|after/i);
  peers.rows[0][0].run();
  expect(onInspectFinding).toHaveBeenCalledWith("f-9");
  view.destroy();
});

it("keeps Gaps read-only and masks unsupported findings even when Matches has a review host", () => {
  const comparisonSummary = { coverage: "partial" as const, reason: "Missing index", total: 89,
    items: [{ findingId: "gap", change: "Removed", before: "Record", after: "", grade: "verified" as const }] };
  const view = createStudioView({ dataset: { ...dataset, queue: { items: [pair], total: 1 }, comparisonSummary },
    review: { authorized: true, decide: vi.fn() } }, "ReconciliationView");
  button(view.snapshot.left, "Gaps").run();
  const table = widgets(view.snapshot.main).find(w => w.kind === "table");
  expect(table.rows[0].slice(1)).toEqual(["Unknown", "Record", "", "— Unknown"]);
  table.rows[0][0].run();
  expect(labels(view.snapshot.right)).toContain("Missing index");
  const { left, main, right } = view.snapshot;
  const displayed = [...labels(left), ...labels(main), ...labels(right), ...table.rows[0].slice(1)];
  for (const hidden of ["Removed", "✓ Verified", "Accept", "Reject", "Gaps · 89"]) expect(displayed).not.toContain(hidden);
  button(view.snapshot.left, "Matches").run();
  expect(button(view.snapshot.right, "Accept")).toBeDefined();
  view.destroy();
});
