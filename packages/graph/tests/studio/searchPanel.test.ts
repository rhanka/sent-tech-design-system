import { describe, expect, it, vi } from "vitest";
import { createStudio, createStudioView, type Answer, type StudioDataset } from "../../src/studio";
import { searchPanel } from "../../src/studio/panels.js";
import { formatScore } from "../../src/studio/searchPanel.js";

function walk(node: any, out: any[] = []): any[] {
  if (!node) return out;
  out.push(node);
  if (Array.isArray(node.children)) {
    for (const child of node.children) walk(child, out);
  }
  return out;
}

function makeUi() {
  const ui = {
    sections: Object.create(null) as Record<string, boolean>,
    refresh: vi.fn(),
  };
  return ui;
}

function model(overrides: Record<string, any> = {}) {
  const dispatch = overrides.dispatch ?? vi.fn();
  return {
    dataset: {
      id: "demo",
      label: "Demo",
      revision: "1",
      search: vi.fn(async () => ({ results: [] } as Answer)),
    } as StudioDataset,
    state: {
      activeView: "answer",
      query: "",
      question: "",
      reviewQuery: "",
      checked: [],
      active: null,
      focusId: null,
      selection: { types: [], communities: [], entities: [] },
      options: { groupBy: { grouped: [] }, visibility: { hidden: [], solo: [] }, showWeakLinks: true, timeCursor: null },
      source: null,
    },
    answer: undefined,
    indexSize: undefined,
    locale: "en",
    labels: undefined,
    dispatch,
    ...overrides,
  };
}

describe("formatScore", () => {
  it("matches Engram retrieval.js precision rules", () => {
    expect(formatScore(undefined)).toBe("—");
    expect(formatScore(null)).toBe("—");
    expect(formatScore(NaN)).toBe("—");
    expect(formatScore(Infinity)).toBe("—");
    expect(formatScore(0)).toBe("0");
    expect(formatScore(123.45)).toBe("123");
    expect(formatScore(100)).toBe("100");
    expect(formatScore(12.34)).toBe("12.3");
    expect(formatScore(10)).toBe("10.0");
    expect(formatScore(0.834)).toBe("0.83");
    expect(formatScore(3.5)).toBe("3.50");
  });
});

describe("searchPanel", () => {
  it("re-exports searchPanel from panels.js", () => {
    expect(typeof searchPanel).toBe("function");
  });

  it("handles loading index state in EN and FR and blocks submit", () => {
    const dispatch = vi.fn();
    const enNodes = walk(searchPanel(model({
      indexSize: "loading",
      locale: "en",
      dispatch,
      state: { ...model().state, question: "alpha" },
    })));
    expect(enNodes.some((n) => n.kind === "status" && n.label === "Loading search index…")).toBe(true);
    const btn = enNodes.find((n) => n.kind === "button" && n.label === "Search");
    expect(btn.disabled).toBe(true);
    btn.run();
    const field = enNodes.find((n) => n.kind === "search");
    field.submit();
    expect(dispatch).not.toHaveBeenCalled();

    const frNodes = walk(searchPanel(model({ indexSize: "loading", locale: "fr", dispatch })));
    expect(frNodes.some((n) => n.kind === "status" && n.label === "Chargement de l’index de recherche…")).toBe(true);
  });

  it("treats missing search callback, null indexSize, and 0 indexSize as absent", () => {
    for (const override of [
      { dataset: { id: "d", label: "D", revision: "1" }, indexSize: undefined },
      { indexSize: null },
      { indexSize: 0 },
    ]) {
      const nodesEn = walk(searchPanel(model({ locale: "en", ...override })));
      expect(nodesEn.some((n) => n.kind === "status" && n.label === "No search index available.")).toBe(true);
      expect(nodesEn.some((n) => n.kind === "search")).toBe(false);

      const nodesFr = walk(searchPanel(model({ locale: "fr", ...override })));
      expect(nodesFr.some((n) => n.kind === "status" && n.label === "Index indisponible.")).toBe(true);
    }
  });

  it("keeps hosts that only pass dataset.search working and shows numeric idle counts", () => {
    const legacy = walk(searchPanel(model({ indexSize: undefined, locale: "en" })));
    expect(legacy.some((n) => n.kind === "search")).toBe(true);
    expect(legacy.some((n) => n.label === "Ask a question to search the graph.")).toBe(true);

    const countedEn = walk(searchPanel(model({ indexSize: 42, locale: "en" })));
    expect(countedEn.some((n) => n.label === "Search ranks 42 indexed entities.")).toBe(true);

    const singleEn = walk(searchPanel(model({ indexSize: 1, locale: "en" })));
    expect(singleEn.some((n) => n.label === "Search ranks 1 indexed entity.")).toBe(true);

    const countedFr = walk(searchPanel(model({ indexSize: 12, locale: "fr" })));
    expect(countedFr.some((n) => n.label === "La recherche classe 12 entités indexées.")).toBe(true);
  });

  it("disables blank requests and trims Enter/click submissions", () => {
    const dispatchBlank = vi.fn();
    const blankNodes = walk(searchPanel(model({
      dispatch: dispatchBlank,
      state: { ...model().state, question: "   \t  " },
    })));
    const blankBtn = blankNodes.find((n) => n.kind === "button" && n.label === "Search");
    expect(blankBtn.disabled).toBe(true);
    blankBtn.run();
    blankNodes.find((n) => n.kind === "search").submit();
    expect(dispatchBlank).not.toHaveBeenCalled();

    const dispatchTrim = vi.fn();
    const nodes = walk(searchPanel(model({
      dispatch: dispatchTrim,
      state: { ...model().state, question: "  alpha beta  " },
    })));
    const btn = nodes.find((n) => n.kind === "button" && n.label === "Search");
    expect(btn.disabled).toBe(false);
    btn.run();
    expect(dispatchTrim.mock.calls).toEqual([
      [{ type: "question", value: "alpha beta" }],
      [{ type: "search" }],
    ]);

    dispatchTrim.mockClear();
    nodes.find((n) => n.kind === "search").submit();
    expect(dispatchTrim.mock.calls).toEqual([
      [{ type: "question", value: "alpha beta" }],
      [{ type: "search" }],
    ]);
  });

  it("distinguishes pending, failed search, refusal, and zero results", () => {
    const pending = walk(searchPanel(model({ answer: { pending: true } })));
    expect(pending.some((n) => n.kind === "status" && n.label === "Searching…")).toBe(true);
    expect(pending.some((n) => n.label === "No results")).toBe(false);

    const failed = walk(searchPanel(model({ answer: { error: true }, locale: "fr" })));
    expect(failed.some((n) => n.kind === "status" && n.label === "Échec de la recherche.")).toBe(true);
    expect(failed.some((n) => n.label === "Aucun résultat")).toBe(false);

    const refusal = walk(searchPanel(model({
      locale: "fr",
      answer: { offline: true, results: [], refusal: "Aucun terme connu." },
    })));
    expect(refusal.some((n) => n.label === "Recherche locale · BM25 et PageRank personnalisé")).toBe(true);
    expect(refusal.some((n) => n.kind === "heading" && n.label === "Aucune correspondance lexicale")).toBe(true);
    expect(refusal.some((n) => n.kind === "status" && n.label === "Aucun terme connu.")).toBe(true);
    expect(refusal.some((n) => n.label === "Aucun résultat")).toBe(false);

    const zero = walk(searchPanel(model({
      locale: "fr",
      answer: { offline: true, results: [] },
    })));
    expect(zero.some((n) => n.kind === "status" && n.label === "Aucun résultat")).toBe(true);
    expect(zero.some((n) => n.label === "Aucune correspondance lexicale")).toBe(false);
  });

  it("renders offline hero, all ranked hits, quote precedence as plain text, and suppresses prose", () => {
    const hostileQuote = `<img src=x onerror=alert(1)> "raw" & **not bold**`;
    const answer: Answer = {
      offline: true,
      prose: "SHOULD NOT APPEAR OFFLINE",
      results: [
        {
          id: "n1",
          label: "Alpha",
          score: 12.34,
          type: "Component",
          community: "Core",
          quote: hostileQuote,
          excerpt: "**fallback** description",
        },
        {
          id: "n2",
          label: "Beta",
          score: 0.834,
          type: "Service",
          community: "Edge",
          excerpt: "**Markdown** description",
        },
        {
          id: "n3",
          label: "Gamma",
          score: 145.6,
          quote: "   ",
          excerpt: "*italic* after blank quote",
        },
      ],
    };

    const nodes = walk(searchPanel(model({ locale: "fr", indexSize: 3, answer })));
    const labels = nodes.map((n) => n.label).filter(Boolean);

    expect(labels).toContain("Recherche locale · BM25 et PageRank personnalisé");
    expect(labels).not.toContain("SHOULD NOT APPEAR OFFLINE");
    expect(labels).toContain("Plus pertinent");
    expect(labels).toContain("Entités pertinentes · 2");
    expect(labels).toContain("Component · Core");
    expect(labels).toContain("Service · Edge");
    expect(labels).toContain("Score 12.3");
    expect(labels).toContain("0.83");
    expect(labels).toContain("146");

    // Quote wins over excerpt and is rendered as plain text (never markdown)
    const quoteNodes = nodes.filter((n) => n.label === hostileQuote);
    expect(quoteNodes.length).toBe(1); // hero only: the best result is not repeated in the ranked list
    expect(quoteNodes.every((n) => n.kind === "text")).toBe(true);
    expect(labels).not.toContain("**fallback** description");

    // Absent / blank quote falls back to markdown excerpt
    expect(nodes.some((n) => n.kind === "markdown" && n.label === "**Markdown** description")).toBe(true);
    expect(nodes.some((n) => n.kind === "markdown" && n.label === "*italic* after blank quote")).toBe(true);

    // Ordering: hero (Plus pertinent / Alpha) precedes ranked list (2 Beta, 3 Gamma)
    const heroIdx = labels.indexOf("Plus pertinent");
    const listIdx = labels.indexOf("Entités pertinentes · 2");
    const betaIdx = labels.indexOf("Beta");
    const gammaIdx = labels.indexOf("Gamma");
    expect(heroIdx).toBeGreaterThan(-1);
    expect(listIdx).toBeGreaterThan(heroIdx);
    expect(betaIdx).toBeGreaterThan(listIdx);
    expect(gammaIdx).toBeGreaterThan(betaIdx);
  });

  it("caps retrieval details seeds at 8, shows BM25 scores, and dispatches open for best/rank/seed", () => {
    const dispatch = vi.fn();
    const ui = makeUi();
    const seeds = Array.from({ length: 12 }, (_, i) => ({
      id: `s${i + 1}`,
      label: `Seed ${i + 1}`,
      bm25: i === 0 ? 15.67 : i === 1 ? 0 : i === 2 ? undefined : i + 0.25,
    }));
    const answer: Answer = {
      offline: true,
      results: [
        { id: "best", label: "Best Node", score: 10 },
        { id: "second", label: "Second Node", score: 2.5 },
      ],
      seeds,
    };

    const closed = walk(searchPanel(model({ locale: "fr", indexSize: 12, answer, dispatch }), ui));
    const sectionClosed = closed.find((n) => n.kind === "section");
    expect(sectionClosed.label).toBe("Détails de la recherche");
    expect(sectionClosed.expanded).toBe(false);
    expect(sectionClosed.children).toHaveLength(0);

    // Expand details section
    sectionClosed.run();
    expect(ui.refresh).toHaveBeenCalledTimes(1);

    const open = walk(searchPanel(model({ locale: "fr", indexSize: 12, answer, dispatch }), ui));
    const sectionOpen = open.find((n) => n.kind === "section");
    expect(sectionOpen.expanded).toBe(true);
    const seedButtons = walk(sectionOpen).filter((n) => n.kind === "button" && n.label?.startsWith("Seed "));
    expect(seedButtons.map((b) => b.label)).toEqual([
      "Seed 1", "Seed 2", "Seed 3", "Seed 4", "Seed 5", "Seed 6", "Seed 7", "Seed 8",
    ]);
    const openLabels = walk(sectionOpen).map((n) => n.label).filter(Boolean);
    expect(openLabels).toContain("bm25 15.7");
    expect(openLabels).toContain("bm25 0");
    expect(openLabels).toContain("bm25 3.25");
    expect(openLabels.some((l) => l === "bm25 undefined" || l === "bm25 —")).toBe(false);

    // Click seed -> open
    seedButtons[0].run();
    expect(dispatch).toHaveBeenLastCalledWith({ type: "open", value: "s1" });

    // Click best title button -> open
    open.find((n) => n.kind === "button" && n.label === "Best Node").run();
    expect(dispatch).toHaveBeenLastCalledWith({ type: "open", value: "best" });

    // Click ranked hit button -> open
    open.find((n) => n.kind === "button" && n.label === "Second Node").run();
    expect(dispatch).toHaveBeenLastCalledWith({ type: "open", value: "second" });
  });

  it("preserves non-offline prose, details, and toFixed(3) score formatting", () => {
    const answer: Answer = {
      prose: "Generated **answer**",
      details: "Model details",
      results: [{ id: "a", label: "Node A", score: 0.5, excerpt: "Excerpt text" }],
    };
    const nodes = walk(searchPanel(model({ locale: "en", answer })));
    expect(nodes.some((n) => n.kind === "markdown" && n.label === "Generated **answer**")).toBe(true);
    expect(nodes.some((n) => n.kind === "muted" && n.label === "Model details")).toBe(true);
    expect(nodes.some((n) => n.kind === "muted" && n.label === "Score 0.500")).toBe(true);
    expect(nodes.some((n) => n.label === "Local search · BM25 and personalized PageRank")).toBe(false);
    expect(nodes.some((n) => n.kind === "section")).toBe(false);
  });

  it("jumps from offline search hit to workspace focus via createStudioView", async () => {
    const dataset: StudioDataset = {
      id: "demo",
      label: "Demo",
      revision: "1",
      graph: {
        nodes: [
          { id: "alpha", label: "Alpha", type: "Component", x: 0, y: 0 },
          { id: "beta", label: "Beta", type: "Service", x: 10, y: 10 },
        ],
      },
      search: async () => ({
        offline: true,
        results: [
          { id: "alpha", label: "Alpha", score: 4.2, type: "Component", quote: "Quoted evidence" },
          { id: "beta", label: "Beta", score: 1.1, type: "Service" },
        ],
        seeds: [{ id: "beta", label: "Beta", bm25: 2.3 }],
      }),
    };
    const view = createStudioView({ dataset, indexSize: 2, locale: "fr" });
    try {
      view.controller.dispatch({ type: "view", value: "answer" });
      view.controller.dispatch({ type: "question", value: "alpha" });
      view.controller.dispatch({ type: "search" });
      await Promise.resolve();
      await Promise.resolve();

      const before = walk(view.snapshot.main);
      const details = before.find((n) => n.kind === "section" && n.label === "Détails de la recherche");
      expect(details.expanded).toBe(false);
      details.run();

      const after = walk(view.snapshot.main);
      const reopened = after.find((n) => n.kind === "section" && n.label === "Détails de la recherche");
      expect(reopened.expanded).toBe(true);

      // Jump from seed into workspace
      walk(reopened).find((n) => n.kind === "button" && n.label === "Beta").run();
      expect(view.snapshot.model.state.activeView).toBe("workspace");
      expect(view.snapshot.model.state.focusId).toBe("beta");
    } finally {
      view.destroy();
    }
  });
});
