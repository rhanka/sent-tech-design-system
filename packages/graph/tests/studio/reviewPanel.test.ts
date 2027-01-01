import { describe, expect, it, vi } from "vitest";
import { createStudioView, type StudioDataset, type StudioProps } from "../../src/studio";

const graph = {
  nodes: [
    { id: "a", label: "Alpha", type: "Component", x: 0, y: 0, description: "Alpha desc" },
    { id: "b", label: "Beta", type: "Component", x: 10, y: 0, description: "Beta desc" },
    { id: "c", label: "Gamma", type: "Service", x: 20, y: 0 },
    { id: "d", label: "Delta", type: "Service", x: 30, y: 0 },
    { id: "e", label: "Epsilon", type: "Tool", x: 40, y: 0 },
    { id: "f", label: "Zeta", type: "Tool", x: 50, y: 0 },
  ],
  links: [],
};
const rows = [
  { rowId: "r1", leftId: "a", rightId: "b", score: 0.9, operation: "merge", shared_terms: ["alpha"], reasons: ["Same purpose"], evidence_refs: ["ev-1"] },
  { rowId: "r2", leftId: "c", rightId: "d", score: 0.5, shared_terms: ["alpha"], evidence_refs: [] },
  { rowId: "r3", leftId: "e", rightId: "f", score: 0.2, shared_terms: ["beta"] },
];

function setup(extra: Partial<StudioProps> = {}, queue: StudioDataset["queue"] | null = { items: rows, total: 3 }) {
  const run = vi.fn(async () => ({ valid: true, stale: false }));
  const dataset: StudioDataset = { id: "demo", label: "Demo", revision: "1", graph, queue: queue ?? undefined } as StudioDataset;
  const view = createStudioView({ dataset, patch: { authorized: true, run }, locale: "fr", ...extra }, "ReconciliationView");
  return { view, run, dataset };
}

function widgets(root: any): any[] {
  return root ? [root, ...(root.children ?? []).flatMap(widgets)] : [];
}
function labels(root: any) {
  return widgets(root).map(w => w.label).filter(Boolean) as string[];
}
function button(root: any, label: string) {
  return widgets(root).find(w => w.kind === "button" && w.label === label);
}
async function click(root: any, label: string) {
  const b = button(root, label);
  expect(b, label).toBeDefined();
  await b.run();
}

describe("reviewPanel actions (lot 10)", () => {
  it("triggers the four single actions with exact arguments", async () => {
    const cases = [
      ["Vérifier", "validate", "accept"],
      ["Simuler", "dry-run", "accept"],
      ["Accepter", "apply", "accept"],
      ["Rejeter", "apply", "reject"],
    ] as const;
    for (const [label, stage, verdict] of cases) {
      const { view, run } = setup();
      await click(view.snapshot.right, label);
      expect(run).toHaveBeenCalledTimes(1);
      expect(run.mock.calls[0][0]).toEqual({ rowId: "r1", stage, verdict });
      expect(run.mock.calls[0][1]).toBeInstanceOf(AbortSignal);
      view.destroy();
    }
  });

  it("triggers both bulk actions with the visible checked count", async () => {
    for (const [label, verdict] of [["Accepter la sélection · 2", "accept"], ["Rejeter la sélection · 2", "reject"]] as const) {
      const { view, run } = setup({ state: { checked: ["r1", "r2"] } });
      await click(view.snapshot.left, label);
      expect(run.mock.calls.map(([input]: any[]) => input)).toEqual([
        { rowId: "r1", stage: "apply", verdict },
        { rowId: "r2", stage: "apply", verdict },
      ]);
      view.destroy();
    }
  });

  it("counts visible ROWS on select-visible, not the checked subset", async () => {
    // One row visible, none checked: the label counts the visible row.
    const { view } = setup({ state: { reviewQuery: "epsilon" } });
    expect(button(view.snapshot.left, "Sélectionner les lignes visibles · 1")).toBeDefined();
    expect(button(view.snapshot.left, "Sélectionner les lignes visibles · 0")).toBeUndefined();
    view.destroy();

    const all = setup();
    expect(button(all.view.snapshot.left, "Sélectionner les lignes visibles · 3")).toBeDefined();
    all.view.destroy();
  });

  it("counts only visible checked rows after filtering", async () => {
    const { view, run } = setup({ state: { checked: ["r1", "r2", "r3"], reviewQuery: "alpha" } });
    expect(button(view.snapshot.left, "Accepter la sélection · 2")).toBeDefined();
    expect(button(view.snapshot.left, "Accepter la sélection · 3")).toBeUndefined();
    await click(view.snapshot.left, "Accepter la sélection · 2");
    expect(run.mock.calls.map(([input]: any[]) => input.rowId)).toEqual(["r1", "r2"]);
    view.destroy();
  });

  it("respects host-seeded active and checked rows", () => {
    const { view } = setup({ state: { active: "r2", checked: ["r3"] } });
    const right = labels(view.snapshot.right);
    expect(right).toContain("Gamma");
    expect(right).toContain("Delta");
    expect(view.snapshot.model.comparison?.active?.rowId).toBe("r2");
    const checks = widgets(view.snapshot.left).filter(w => w.kind === "button" && (w.label === "✓" || w.label === "○"));
    expect(checks.filter(w => w.label === "✓")).toHaveLength(1);
    view.destroy();
  });

  it("shows candidate/canonical labels, operation, reasons and evidence counts, never score as probability", () => {
    const { view } = setup({ locale: "en" });
    const right = labels(view.snapshot.right);
    expect(right).toContain("Candidate");
    expect(right).toContain("Canonical");
    expect(right).toContain("Operation · merge");
    expect(right).toContain("Linkage score · 0.9");
    expect(right).toContain("Probability · Not available");
    expect(right.join(" ")).not.toContain("Probability · 90%");
    expect(right).toContain("Reasons · 1");
    expect(right).toContain("Same purpose");
    expect(right).toContain("Evidence · 1");
    expect(right).toContain("Shared terms · alpha");
    view.destroy();
  });

  it("expands evidence with an empty state", () => {
    const { view } = setup({ state: { active: "r2" } });
    const section = widgets(view.snapshot.right).find(w => w.kind === "section" && w.label === "Sources · 0");
    expect(section).toBeDefined();
    section.run();
    expect(labels(view.snapshot.right)).toContain("Aucune référence.");
    view.destroy();
  });

  it("B5 shows the host failure message on the failed row", async () => {
    const { view } = setup({ patch: { authorized: true,
      run: vi.fn(async () => ({ valid: false, stale: false, message: "Profile hash mismatch" })) } });
    await click(view.snapshot.right, "Accepter");
    const right = labels(view.snapshot.right).join(" ");
    expect(right).toContain("Profile hash mismatch");
    expect(right).toContain("r1");
    view.destroy();
  });

  it("B5 shows the simulated changes after a dry run", async () => {
    const { view } = setup({ patch: { authorized: true,
      run: vi.fn(async () => ({ valid: true, stale: false, changes: ["state/patches/p1.json"] })) } });
    await click(view.snapshot.right, "Simuler");
    const right = labels(view.snapshot.right).join(" ");
    expect(right).toContain("state/patches/p1.json");
    view.destroy();
  });

  it("non-blocking: queue rows carry the candidate score and comparePanel guards queueStatus", () => {
    const { view } = setup();
    const rowButton = widgets(view.snapshot.left).find((w: any) =>
      w.kind === "button" && String(w.label).includes("Alpha") && String(w.label).includes("↔"));
    expect(rowButton.label).toContain("0.9");
    view.destroy();

    const loading = setup({ queueStatus: "loading" });
    expect(labels(loading.view.snapshot.right)).toContain("Chargement des candidats…");
    expect(button(loading.view.snapshot.right, "Accepter")).toBeUndefined();
    loading.view.destroy();

    const errored = setup({ queueStatus: "error" });
    expect(labels(errored.view.snapshot.right)).toContain("Échec du chargement des candidats");
    expect(button(errored.view.snapshot.right, "Accepter")).toBeUndefined();
    errored.view.destroy();
  });

  it("non-blocking: missing-side alert agrees when both sides are missing", () => {
    const { view } = setup({}, { items: [{ rowId: "rm", leftId: "ghost1", rightId: "ghost2" }], total: 1 } as never);
    const right = labels(view.snapshot.right).join(" ");
    expect(right).toContain("ne sont pas dans le graphe");
    view.destroy();
  });

  it("shows the report after the last row disappears", async () => {
    const { view } = setup({ state: { active: "r3" } });
    await click(view.snapshot.right, "Accepter");
    expect(view.snapshot.model.queue).toMatchObject({ items: [{ rowId: "r1" }, { rowId: "r2" }], total: 2 });
    // Apply the remaining rows in bulk, then the queue is empty but report stays.
    view.controller.dispatch({ type: "check", value: "r1" });
    view.controller.dispatch({ type: "check", value: "r2" });
    await click(view.snapshot.left, "Accepter la sélection · 2");
    expect(labels(view.snapshot.left)).toContain("Aucun candidat disponible");
    const right = labels(view.snapshot.right).join(" ");
    expect(right).toContain("Résultat");
    expect(right).toContain("r1");
    expect(right).toContain("r2");
    view.destroy();
  });
});

describe("reviewPanel states and blocked mutations", () => {
  it("distinguishes loading, unavailable, error, empty, partial and no-match", () => {
    const loading = setup({ queueStatus: "loading" }, null);
    expect(labels(loading.view.snapshot.left)).toContain("Chargement des candidats…");
    loading.view.destroy();

    const unavailable = setup({}, null);
    expect(labels(unavailable.view.snapshot.left)).toContain("Liste de candidats indisponible");
    unavailable.view.destroy();

    const errored = setup({ queueStatus: "error" }, null);
    expect(labels(errored.view.snapshot.left)).toContain("Échec du chargement des candidats");
    errored.view.destroy();

    const empty = setup({}, { items: [], total: 0 });
    expect(labels(empty.view.snapshot.left)).toContain("Aucun candidat disponible");
    empty.view.destroy();

    const partial = setup({}, { items: rows.slice(0, 1), total: 5 });
    expect(labels(partial.view.snapshot.left).join(" ")).toContain("Liste partielle · 1 sur 5");
    partial.view.destroy();

    const noMatch = setup({ state: { reviewQuery: "zzz" } });
    expect(labels(noMatch.view.snapshot.left)).toContain("Aucun candidat correspondant");
    noMatch.view.destroy();
  });

  it("blocks stale inputs: distinct status, disabled actions, zero host calls", async () => {
    const { view, run } = setup({}, { items: rows, total: 3, stale: true });
    expect(labels(view.snapshot.left)).toContain("Candidats périmés");
    expect(labels(view.snapshot.right)).toContain("Candidats périmés");
    const accept = button(view.snapshot.right, "Accepter");
    expect(accept.disabled).toBe(true);
    await accept.run();
    expect(run).not.toHaveBeenCalled();
    view.destroy();
  });

  it("blocks missing-side inputs with an alert, disabled actions and zero host calls", async () => {
    const { view, run } = setup({}, { items: [{ rowId: "rm", leftId: "ghost", rightId: "a" }], total: 1 });
    const right = labels(view.snapshot.right).join(" ");
    expect(right).toContain("ghost");
    expect(right).toContain("n’est pas dans le graphe chargé");
    const accept = button(view.snapshot.right, "Accepter");
    expect(accept.disabled).toBe(true);
    await accept.run();
    expect(run).not.toHaveBeenCalled();
    view.destroy();
  });

  it("blocks read-only inputs and shows no write actions without a patch host", async () => {
    const run = vi.fn(async () => ({ valid: true, stale: false }));
    const readOnly = setup({ patch: { authorized: false, run } });
    const accept = button(readOnly.view.snapshot.right, "Accepter");
    expect(accept.disabled).toBe(true);
    await accept.run();
    expect(run).not.toHaveBeenCalled();
    readOnly.view.destroy();

    const bare = createStudioView({
      dataset: { id: "demo", label: "Demo", revision: "1", graph, queue: { items: rows, total: 3 } },
      locale: "fr",
    }, "ReconciliationView");
    expect(button(bare.snapshot.right, "Accepter")).toBeUndefined();
    expect(button(bare.snapshot.left, "Accepter la sélection · 0")).toBeUndefined();
    bare.destroy();
  });

  it("shows busy distinctly while a patch is pending", async () => {
    let release!: (v: { valid: boolean; stale: boolean }) => void;
    const run = vi.fn(() => new Promise<{ valid: boolean; stale: boolean }>(resolve => { release = resolve; }));
    const { view } = setup({ patch: { authorized: true, run } });
    const pending = button(view.snapshot.right, "Vérifier").run();
    expect(labels(view.snapshot.right)).toContain("Envoi en cours…");
    expect(button(view.snapshot.right, "Accepter").disabled).toBe(true);
    release({ valid: true, stale: false });
    await pending;
    view.destroy();
  });
});
