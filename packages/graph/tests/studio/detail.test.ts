import { describe, expect, it } from "vitest";
import { citationGroups, declaredCitationTotal, projectDetail, sourceValue } from "../../src/studio/detail.js";
import { createStudioView } from "../../src/studio";

type W = Record<string, any>;

function walk(w: W | undefined | null, out: W[] = []): W[] {
  if (!w || typeof w !== "object") return out;
  out.push(w);
  for (const c of w.children ?? []) walk(c, out);
  return out;
}
const labels = (w: W) => walk(w).map((x) => x.label).filter((x) => x !== undefined);
const buttons = (w: W) => walk(w).filter((x) => x.kind === "button");
const sections = (w: W, key: string) =>
  walk(w).filter((x) => x.kind === "section" && String(x.key).startsWith(key));

const nodeA: any = {
  id: "a", label: "Alpha", type: "Component", community_name: "C1", status: "ready",
  confidence: 0, source_file: "docs/a.md", source_location: "§3",
  attributes: { version: "2", repository: "invented/alpha" },
  citations: [{ source_file: "docs/inline.md", section: "Inline", quote: "inline quote" }],
};
const nodeB: any = {
  id: "b", label: "Beta", type: "Component", community_name: "C1", confidence: 0.5,
  citations: [{ source_file: "docs/b.md", quote: "inline-b" }],
};
const nodeC: any = { id: "c", label: "Gamma", type: "Prop", community_name: "C2" };
const graph: any = {
  nodes: [nodeA, nodeB, nodeC],
  links: [
    { source: "a", target: "b", relation: "uses" },
    { source: "c", target: "a", relation: "feeds" },
  ],
};
const detailA = {
  description: "Generated **alpha**.", provisional: true, citationCount: 214,
  references: [
    { file: "docs/z.md", section: "Intro", quote: "same quote", page: 2 },
    { file: "docs/a.md", section: "Body", quote: "same quote", page: 1 },
    { file: "docs/z.md", quote: "unique" },
  ],
};
const detailB = { description: null, references: [] as never[] };

function makeView(locale: "en" | "fr" = "en", extra: Record<string, any> = {}) {
  const props: any = {
    dataset: { id: "demo", label: "Atelier", revision: "1", graph },
    locale,
    details: { a: detailA, b: detailB },
    state: { focusId: "a", selection: { types: ["Component"], communities: ["C1"], entities: ["c", "a"] } },
    ...extra,
  };
  const view = createStudioView(props);
  return { view, props };
}
const right = (view: any) => view.snapshot.right as W;
function expand(view: any, prefix: string) {
  for (const s of sections(right(view), prefix)) if (!s.expanded) s.run();
}

describe("detail projection", () => {
  it("projects the host detail over raw display fields only, keeping confidence 0", () => {
    expect(projectDetail(nodeA, detailA)).toMatchObject({
      type: "Component", community: "C1", status: "ready", confidence: 0,
      sourcePath: "docs/a.md:§3", description: "Generated **alpha**.", provisional: true, hasDetail: true,
    });
    expect(projectDetail(nodeA, undefined)).toMatchObject({ confidence: 0, provisional: false, hasDetail: false });
    expect(projectDetail(nodeB, detailB)).toMatchObject({ description: null, hasDetail: true });
  });

  it("keeps original index and reference id after grouping, files by descending count", () => {
    const groups = citationGroups(nodeA, detailA);
    expect(groups.map((g) => [g.file, g.count])).toEqual([["docs/z.md", 2], ["docs/a.md", 1]]);
    expect(groups[0].passages.map((p) => [p.index, p.id, p.quote])).toEqual([
      [0, "a#1", "same quote"], [2, "a#3", "unique"],
    ]);
    expect(groups[1].passages.map((p) => [p.index, p.id, p.page, p.section])).toEqual([[1, "a#2", 1, "Body"]]);
  });

  it("lets an empty full references list win over inline citations", () => {
    expect(citationGroups(nodeB, detailB)).toEqual([]);
    expect(declaredCitationTotal(nodeB, detailB, [])).toBe(0);
    expect(declaredCitationTotal(nodeA, detailA, citationGroups(nodeA, detailA))).toBe(214);
    expect(declaredCitationTotal({ ...nodeA, citation_count: 7 }, undefined, citationGroups(nodeA, undefined))).toBe(7);
  });

  it("scopes a fresh source as entity, keeps same-owner scope, switches owner to selection", () => {
    expect(sourceValue({ state: { source: null } }, "a", "a#1")).toEqual({ owner: "a", id: "a#1", scope: "entity" });
    expect(sourceValue({ state: { source: { owner: "a", id: "a#1", scope: "selection" } } }, "a", "a#2"))
      .toEqual({ owner: "a", id: "a#2", scope: "selection" });
    expect(sourceValue({ state: { source: { owner: "a", id: "a#1", scope: "entity" } } }, "b", "b#1"))
      .toEqual({ owner: "b", id: "b#1", scope: "selection" });
  });
});

describe("inspector selection buckets", () => {
  it("counts chosen entries separately from highlighted nodes and lists buckets", () => {
    const { view } = makeView();
    const all = labels(right(view));
    expect(all).toContain("Chosen entries · 4");
    expect(all).toContain("Highlighted nodes · 3");
    expect(all).toContain("Component");
    expect(all).toContain("C1");
    // Type/community buckets have one remove each; bucket members are not removable.
    const removes = buttons(right(view)).filter((b) => String(b.title).startsWith("Remove "));
    expect(removes.map((b) => b.title).sort()).toEqual([
      "Remove Alpha", "Remove C1", "Remove Component", "Remove Gamma",
    ]);
    // Direct entities are sorted by label.
    const direct = sections(right(view), "sel-entities")[0];
    expect(direct.children.map((r: W) => r.children[0].label)).toEqual(["▾ Alpha", "▸ Gamma"]);
    view.destroy();
  });

  it("collapses focus without deselecting, and removes only via the remove button", () => {
    const { view } = makeView();
    const head = () => buttons(sections(right(view), "sel-entities")[0])
      .find((b) => b.label === "▸ Gamma" || b.label === "▾ Gamma");
    head()!.run();
    expect(view.snapshot.model.state.focusId).toBe("c");
    expect(view.snapshot.model.state.selection.entities).toContain("c");
    head()!.run();
    expect(view.snapshot.model.state.focusId).toBeNull();
    expect(view.snapshot.model.state.selection.entities).toContain("c");
    const removeGamma = buttons(right(view)).find((b) => b.title === "Remove Gamma");
    removeGamma!.run();
    expect(view.snapshot.model.state.selection.entities).not.toContain("c");
    view.destroy();
  });

  it("removing a bucket dispatches its toggle", () => {
    const { view } = makeView();
    buttons(right(view)).find((b) => b.title === "Remove Component")!.run();
    expect(view.snapshot.model.state.selection.types).toEqual([]);
    buttons(right(view)).find((b) => b.title === "Remove C1")!.run();
    expect(view.snapshot.model.state.selection.communities).toEqual([]);
    view.destroy();
  });
});

describe("inspector entity detail", () => {
  it("shows confidence 0, community, status, source path and the provisional markdown note", () => {
    const { view } = makeView();
    const all = labels(right(view));
    expect(all).toContain("Confidence · 0");
    expect(all).toContain("Component · C1 · ready");
    expect(all).toContain("Source · docs/a.md:§3");
    expect(walk(right(view)).some((w) => w.kind === "markdown" && w.label === "Generated **alpha**." )).toBe(true);
    expect(all.some((l) => String(l).includes("Provisional description"))).toBe(true);
    // Raw properties survive alongside the detail.
    expect(all.some((l) => String(l).includes("version: 2"))).toBe(true);
    view.destroy();
  });

  it("shows the unavailable-description state when the detail description is null", () => {
    const { view } = makeView();
    view.controller.dispatch({ type: "open", value: "b" });
    const all = labels(right(view));
    expect(all.some((l) => String(l).includes("No generated description"))).toBe(true);
    view.destroy();
  });

  it("shows relation arrows in both directions and relation targets open their entity", () => {
    const { view } = makeView();
    const rel = sections(right(view), "relations")[0];
    expect(rel.expanded).toBe(true);
    const rows = rel.children.map((r: W) => r.children.map((c: W) => c.label));
    expect(rows).toEqual([["uses", "→", "Beta"], ["feeds", "←", "Gamma"]]);
    rel.children[0].children[2].run();
    expect(view.snapshot.model.state.focusId).toBe("b");
    view.destroy();
  });

  it("gives empty states for relations and citations", () => {
    const { view } = makeView();
    view.controller.dispatch({ type: "open", value: "b" });
    expect(labels(right(view))).toContain("No citations recorded.");
    view.destroy();
    const isolated = makeView("en", {
      dataset: { id: "demo", label: "Atelier", revision: "1", graph: { ...graph, nodes: [...graph.nodes, { id: "d", label: "Delta", type: "Prop" }] } },
      details: {},
      state: { focusId: "d", selection: { types: [], communities: [], entities: ["d"] } },
    });
    // Empty relations section is folded; expanding it shows the empty state.
    const relations = walk(right(isolated.view)).find(w => w.kind === "section" && w.label === "Relations · 0");
    expect(relations?.expanded).toBe(false);
    relations.run();
    expect(labels(right(isolated.view))).toContain("No relations.");
    expect(labels(right(isolated.view))).toContain("No citations recorded.");
    isolated.view.destroy();
  });
});

describe("inspector citations", () => {
  it("shows the declared total and only offers Voir la source with renderSource", () => {
    const plain = makeView();
    expand(plain.view, "citations:");
    expect(sections(right(plain.view), "references")[0].label).toBe("Citations · 214");
    expect(buttons(right(plain.view)).some((b) => String(b.label).startsWith("View source"))).toBe(false);
    plain.view.destroy();

    const hosted = makeView("en", { renderSource: () => {} });
    expand(hosted.view, "citations:");
    const sourceButtons = buttons(right(hosted.view)).filter((b) => String(b.label).startsWith("View source"));
    expect(sourceButtons.map((b) => b.label)).toContain("View source · p.1");
    // Duplicate quotes stay distinct passages with distinct ids.
    expect(sourceButtons.map((b) => b.label).filter((l) => String(l).includes("p."))).toHaveLength(2);
    hosted.view.destroy();
  });

  it("opens the focused entity on View source with entity scope, keeping scope on the same owner", () => {
    const { view } = makeView("en", { renderSource: () => {} });
    expand(view, "citations:a:docs/a.md");
    const btn = buttons(right(view)).find((b) => b.label === "View source · p.1");
    btn!.run();
    expect(view.snapshot.model.state.source).toEqual({ owner: "a", id: "a#2", scope: "entity" });
    // Host moved the thread to selection scope for the same owner: a second
    // click on another passage of a keeps that scope.
    view.controller.dispatch({ type: "source", value: { owner: "a", id: "a#2", scope: "selection" } });
    expand(view, "citations:a:docs/z.md");
    buttons(right(view)).find((b) => b.label === "View source · p.2")!.run();
    expect(view.snapshot.model.state.source).toEqual({ owner: "a", id: "a#1", scope: "selection" });
    view.destroy();
  });

  it("marks the current passage and expands its file when the source state names it", () => {
    const { view } = makeView("en", { renderSource: () => {} });
    view.controller.dispatch({ type: "source", value: { owner: "a", id: "a#2", scope: "entity" } });
    const current = walk(right(view)).filter((w) => w.current === true);
    expect(current).toHaveLength(1);
    expect(current[0]).toMatchObject({ citeKey: "a#a#2", owner: "a", citeId: "a#2", index: 1 });
    const file = sections(right(view), "citations:a:docs/a.md")[0];
    expect(file.expanded).toBe(true);
    view.destroy();
  });

  it("re-expands a collapsed citation file when its passage is reopened, but respects a manual collapse while current", () => {
    const { view } = makeView("en", { renderSource: () => {} });
    const fileA = () => sections(right(view), "citations:a:docs/a.md")[0];
    view.controller.dispatch({ type: "source", value: { owner: "a", id: "a#2", scope: "entity" } });
    expect(fileA().expanded).toBe(true);
    fileA().run(); // manual collapse while a#2 is current: respected
    expect(fileA().expanded).toBe(false);
    view.controller.dispatch({ type: "source", value: null });
    view.controller.dispatch({ type: "source", value: { owner: "a", id: "a#2", scope: "entity" } });
    expect(fileA().expanded).toBe(true);
    view.destroy();
  });

  it("keeps raw properties and confidence when details update to a null description", () => {
    const { view, props } = makeView();
    view.controller.update({ ...props, details: { a: { description: null } } });
    const all = labels(right(view));
    expect(all.some((l) => String(l).includes("repository: invented/alpha"))).toBe(true);
    expect(all).toContain("Confidence · 0");
    expect(all.some((l) => String(l).includes("No generated description"))).toBe(true);
    view.destroy();
  });

  it("renders French labels when the host chooses fr", () => {
    const { view } = makeView("fr", { renderSource: () => {} });
    expand(view, "citations:");
    const all = labels(right(view));
    expect(all).toContain("Entrées choisies · 4");
    expect(all.some((l) => String(l).includes("Description provisoire"))).toBe(true);
    expect(buttons(right(view)).some((b) => String(b.label).startsWith("Voir la source"))).toBe(true);
    view.destroy();
  });
});
