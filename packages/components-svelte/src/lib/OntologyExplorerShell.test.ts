/**
 * `OntologyExplorerShell` — the Lot-1 shell contract (design §1.A).
 *
 * The two behaviours that are easy to lose in a refactor and impossible to see
 * in a screenshot are covered first: collapsing a pane must NOT unmount it
 * (node identity), and the bracket shortcuts must never steal a typed bracket.
 */
import { fireEvent, render } from "@testing-library/svelte";
import { createRawSnippet } from "svelte";
import { describe, expect, it, vi } from "vitest";
import type { ExplorerSourceDocument, Selection } from "@sentropic/diagram-canvas";
import OntologyExplorerShell from "./OntologyExplorerShell.svelte";
import ExplorerTree from "./ExplorerTree.svelte";
import EntityInspector from "./EntityInspector.svelte";
import type { ExplorerSearchEntry } from "@sentropic/diagram-canvas";

const snippet = (html: string) => createRawSnippet(() => ({ render: () => `<div>${html}</div>` }));

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

const source: ExplorerSourceDocument = {
  entities: {
    "entity-1": {
      id: "entity-1",
      label: "Order profile",
      kindLabel: "Data model",
      detail: "Synthetic description of the order profile.",
      searchTerms: ["zone 1"],
      properties: [
        { label: "Domain", value: "Finance" },
        { label: "Owner", value: "Data governance office" }
      ],
      provenance: [
        { label: "Source registry", href: "https://registry.test/objects/1" },
        { label: "Index entry", href: "#index-entry", anchor: { label: "§4.2", href: "#section-4-2" } }
      ],
      slideRefs: [{ label: "Quarterly review, slide 12", href: "#slide-12" }],
      workbookRefs: [{ label: "Cost workbook, sheet 3" }],
      neighbours: [{ entityId: "entity-2", label: "Order history", direction: "out" }]
    },
    "entity-2": { id: "entity-2", label: "Order history", kindLabel: "Flow" },
    "entity-3": { id: "entity-3", label: "Customer rollup", kindLabel: "Concept" }
  },
  lineage: [
    {
      id: "lane-1",
      label: "Ingestion",
      kind: "lane",
      children: [{ id: "band-1", label: "Sources", kind: "band", entities: ["entity-1", "entity-2", "entity-3"] }]
    }
  ],
  erd: [{ id: "frame-1", label: "Ordering", kind: "frame", entities: ["entity-1", "entity-2", "entity-3"] }]
};

const shellProps = (overrides: Record<string, unknown> = {}) => ({
  document: source,
  view: "lineage" as const,
  ...overrides
});

describe("OntologyExplorerShell — collapse rails (design §1.A)", () => {
  it("keeps pane controls and main landmarks unique across two shells", () => {
    const shells = [render(OntologyExplorerShell, { props: shellProps() }), render(OntologyExplorerShell, { props: shellProps() })];
    for (const { container } of shells) {
      const main = container.querySelector("main")!;
      expect(document.getElementById(main.id)).toBe(main);
      for (const side of ["left", "right"]) {
        const control = container.querySelector(`[data-explorer-collapse="${side}"]`)!;
        const region = container.querySelector(`[data-explorer-region="${side}"]`)!;
        expect(document.getElementById(control.getAttribute("aria-controls")!)).toBe(region);
      }
    }
  });

  it("should hide a collapsed pane without unmounting it, and re-open the same nodes", async () => {
    const { container } = render(OntologyExplorerShell, { props: shellProps() });
    const tree = container.querySelector('[data-explorer-region="left"] .st-explorerTree');
    expect(tree).not.toBeNull();

    await fireEvent.click(container.querySelector('[data-explorer-collapse="left"]') as HTMLElement);
    const region = container.querySelector('[data-explorer-region="left"]') as HTMLElement;
    expect(region.hasAttribute("hidden")).toBe(true);
    // `inert` keeps the hidden subtree out of the accessibility tree AND out of
    // the tab order, which `hidden` alone does not guarantee for every engine.
    // Svelte assigns the DOM PROPERTY (the boolean IDL attribute), so that is
    // what is asserted — a browser reflects it to the attribute itself.
    expect((region as HTMLElement & { inert: boolean }).inert).toBe(true);
    // The rail button is the re-open affordance and says what it controls.
    const rail = container.querySelector('[data-explorer-rail="left"]') as HTMLElement;
    expect(rail.getAttribute("aria-expanded")).toBe("false");
    expect(rail.getAttribute("aria-controls")).toBe(region.id);
    expect(rail.getAttribute("aria-label")).toBe("Expand the ontology tree");

    await fireEvent.click(rail);
    expect(region.hasAttribute("hidden")).toBe(false);
    expect((region as HTMLElement & { inert: boolean }).inert).toBe(false);
    // Node identity: the tree was never torn down and rebuilt.
    expect(container.querySelector('[data-explorer-region="left"] .st-explorerTree')).toBe(tree);
  });

  it("should hand focus to the rail and give it back to the exact node on re-open", async () => {
    const { container } = render(OntologyExplorerShell, { props: shellProps() });
    const row = container.querySelector("[data-tree-id]") as HTMLElement;
    row.focus();
    expect(document.activeElement).toBe(row);

    await fireEvent.click(container.querySelector('[data-explorer-collapse="left"]') as HTMLElement);
    await flush();
    expect(document.activeElement).toBe(container.querySelector('[data-explorer-rail="left"]'));

    await fireEvent.click(container.querySelector('[data-explorer-rail="left"]') as HTMLElement);
    await flush();
    expect(document.activeElement).toBe(row);
  });

  it("should give focus back when the collapse control itself had it, not only the tree row", async () => {
    const { container } = render(OntologyExplorerShell, { props: shellProps() });
    const collapse = container.querySelector('[data-explorer-collapse="left"]') as HTMLElement;
    // A pointer or a Tab reaches the collapse button before activating it: focus
    // is on that button, in the pane HEADER, outside the pane region.
    collapse.focus();
    expect(document.activeElement).toBe(collapse);
    await fireEvent.click(collapse);
    await flush();
    // Collapsing hands focus to the rail, because the button unmounts…
    const rail = container.querySelector('[data-explorer-rail="left"]') as HTMLElement;
    expect(document.activeElement).toBe(rail);
    await fireEvent.click(rail);
    await flush();
    // …and re-opening lands on a real control again, never on <body>.
    expect(document.activeElement).not.toBe(document.body);
    expect(document.activeElement).toBe(
      container.querySelector('[data-explorer-collapse="left"]')
    );
  });

  it("should report a collapse change once, so the host can persist it", async () => {
    const onPaneCollapseChange = vi.fn();
    const { container } = render(OntologyExplorerShell, {
      props: shellProps({ onPaneCollapseChange })
    });
    await fireEvent.click(container.querySelector('[data-explorer-collapse="right"]') as HTMLElement);
    expect(onPaneCollapseChange).toHaveBeenCalledTimes(1);
    expect(onPaneCollapseChange).toHaveBeenCalledWith("right", true);
  });

  it("should obey a controlled collapse prop instead of internal state", async () => {
    const onPaneCollapseChange = vi.fn();
    const { container } = render(OntologyExplorerShell, {
      props: shellProps({ leftCollapsed: false, onPaneCollapseChange })
    });
    await fireEvent.click(container.querySelector('[data-explorer-collapse="left"]') as HTMLElement);
    expect(onPaneCollapseChange).toHaveBeenCalledWith("left", true);
    // Controlled: the component told the host, it did not decide for it.
    expect(
      (container.querySelector('[data-explorer-region="left"]') as HTMLElement).hasAttribute("hidden")
    ).toBe(false);
  });
});

describe("OntologyExplorerShell — keyboard (design §1.A)", () => {
  it("should toggle both panes with the bracket keys", async () => {
    const { container } = render(OntologyExplorerShell, { props: shellProps() });
    const root = container.querySelector('[data-explorer-shell]') as HTMLElement;
    await fireEvent.keyDown(root, { key: "[" });
    expect(
      (container.querySelector('[data-explorer-region="left"]') as HTMLElement).hasAttribute("hidden")
    ).toBe(true);
    await fireEvent.keyDown(root, { key: "[" });
    expect(
      (container.querySelector('[data-explorer-region="left"]') as HTMLElement).hasAttribute("hidden")
    ).toBe(false);
    await fireEvent.keyDown(root, { key: "]" });
    expect(
      (container.querySelector('[data-explorer-region="right"]') as HTMLElement).hasAttribute("hidden")
    ).toBe(true);
  });

  it("should never steal a bracket typed into a text field", async () => {
    const { container } = render(OntologyExplorerShell, { props: shellProps() });
    const input = container.querySelector('input[type="search"]') as HTMLInputElement;
    await fireEvent.keyDown(input, { key: "[" });
    expect(
      (container.querySelector('[data-explorer-region="left"]') as HTMLElement).hasAttribute("hidden")
    ).toBe(false);
    // The same key from a non-text target still works, so the guard is a guard
    // and not an accident of where the test dispatched the event.
    await fireEvent.keyDown(container.querySelector('[data-explorer-shell]') as HTMLElement, { key: "[" });
    expect(
      (container.querySelector('[data-explorer-region="left"]') as HTMLElement).hasAttribute("hidden")
    ).toBe(true);
  });

  it("should focus the explorer search on Ctrl/Cmd+K, even from a text field", async () => {
    const { container } = render(OntologyExplorerShell, { props: shellProps() });
    const input = container.querySelector('input[type="search"]') as HTMLInputElement;
    input.blur();
    await fireEvent.keyDown(container.querySelector('[data-explorer-shell]') as HTMLElement, {
      key: "k",
      ctrlKey: true
    });
    expect(document.activeElement).toBe(input);
  });

  it("should re-open the collapsed tree before focusing the search on Ctrl/Cmd+K", async () => {
    const { container } = render(OntologyExplorerShell, { props: shellProps() });
    const root = container.querySelector('[data-explorer-shell]') as HTMLElement;
    await fireEvent.keyDown(root, { key: "[" });
    const region = container.querySelector('[data-explorer-region="left"]') as HTMLElement;
    expect(region.hasAttribute("hidden")).toBe(true);
    // Focusing an input inside a hidden pane is a no-op the user cannot see: the
    // shortcut has to bring the pane back first, then land on the field.
    await fireEvent.keyDown(root, { key: "k", ctrlKey: true });
    await flush();
    expect(region.hasAttribute("hidden")).toBe(false);
    expect(document.activeElement).toBe(
      container.querySelector('input[type="search"]') as HTMLInputElement
    );
  });

  it("should peel Esc: the selection first, then the search", async () => {
    const onSelectionChange = vi.fn();
    const selection: Selection = { entityId: "entity-1" };
    const { container, rerender } = render(OntologyExplorerShell, {
      props: shellProps({ selection, onSelectionChange })
    });
    const root = container.querySelector('[data-explorer-shell]') as HTMLElement;

    await fireEvent.keyDown(root, { key: "Escape" });
    expect(onSelectionChange).toHaveBeenCalledTimes(1);
    expect(onSelectionChange).toHaveBeenCalledWith(undefined);

    // With no selection left, the same key clears the search field.
    const input = container.querySelector('input[type="search"]') as HTMLInputElement;
    await fireEvent.input(input, { target: { value: "order" } });
    await rerender(shellProps({ selection: undefined, onSelectionChange }));
    await fireEvent.keyDown(root, { key: "Escape" });
    expect(input.value).toBe("");
  });
});

describe("OntologyExplorerShell — structure (design §1.A)", () => {
  it("should expose the three landmarks, plus the labelled graph region", () => {
    const { getByRole } = render(OntologyExplorerShell, { props: shellProps() });
    expect(getByRole("navigation", { name: "Ontology explorer tree" })).toBeTruthy();
    // `main` comes from AppShell (`mainId`); the centre pane names its own region
    // rather than nesting a second <main>, which no screen reader should ever see.
    expect(getByRole("main")).toBeTruthy();
    expect(getByRole("region", { name: "Lineage view" })).toBeTruthy();
    expect(getByRole("complementary", { name: "Entity inspector" })).toBeTruthy();
  });

  it("should paint a labelled placeholder in the centre pane and the derived counts", () => {
    const { container } = render(OntologyExplorerShell, { props: shellProps() });
    expect(container.querySelector("[data-explorer-placeholder]")).not.toBeNull();
    expect(container.querySelector("[data-explorer-status]")?.textContent).toContain("3 entities");
    // The lane count badge comes from the same walk as the tree.
    const laneRow = container.querySelector('[data-tree-id="lane-1"]');
    expect(laneRow?.textContent).toContain("3");
  });

  it("should render the host's graph snippet instead of the placeholder", () => {
    const { container } = render(OntologyExplorerShell, {
      props: shellProps({ graph: snippet("figure-content") })
    });
    expect(container.textContent).toContain("figure-content");
    expect(container.querySelector("[data-explorer-placeholder]")).toBeNull();
  });

  it("should list every diagnostic in the status strip, never silently", () => {
    const { container } = render(OntologyExplorerShell, {
      props: shellProps({
        diagnostics: [
          { code: "host-warning", severity: "warning", message: "The contract is one revision behind." }
        ]
      })
    });
    const entry = container.querySelector('[data-explorer-diagnostic="host-warning"]');
    expect(entry?.textContent).toContain("one revision behind");
    expect(entry?.getAttribute("data-severity")).toBe("warning");
  });

  it("should surface a projection diagnostic for the selected entity", () => {
    const broken: ExplorerSourceDocument = {
      ...source,
      entities: {
        ...source.entities,
        "entity-1": {
          ...source.entities["entity-1"]!,
          provenance: [{ label: "Broken export", href: "javascript:alert(1)" }]
        }
      }
    };
    const { container } = render(OntologyExplorerShell, {
      props: { document: broken, view: "lineage", selection: { entityId: "entity-1" } }
    });
    expect(container.querySelector('[data-explorer-diagnostic="explorer-href-scheme"]')).not.toBeNull();
  });

  it("should render the empty state for a document with no entity", () => {
    const { container, getByRole } = render(OntologyExplorerShell, {
      props: { document: { entities: {} }, view: "lineage" }
    });
    expect(container.textContent).toContain("This document has no entities.");
    expect(getByRole("main")).toBeTruthy();
  });

  it("should switch view through the segmented control and keep the tree", async () => {
    const onViewChange = vi.fn();
    const { container } = render(OntologyExplorerShell, {
      props: shellProps({ onViewChange })
    });
    const tabs = container.querySelectorAll('[role="tab"]');
    expect(Array.from(tabs).map((tab) => tab.textContent?.trim())).toEqual(["Lineage", "ERD"]);
    await fireEvent.click(container.querySelector('[role="tab"]:not([aria-selected="true"])') as HTMLElement);
    expect(onViewChange).toHaveBeenCalledWith("erd");
    // Switching view never rebuilds the tree region itself.
    expect(container.querySelector('[data-explorer-region="left"]')).not.toBeNull();
  });
});

describe("ExplorerTree — search (design §1.A.1)", () => {
  const nodes = [
    {
      id: "lane-1",
      label: "Ingestion",
      kind: "lane" as const,
      count: 2,
      children: [
        { id: "entity-1", label: "Order profile", kind: "entity" as const, entityId: "entity-1" },
        { id: "entity-2", label: "Customer rollup", kind: "entity" as const, entityId: "entity-2" }
      ]
    }
  ];

  it("should render kind and count badges on group rows", () => {
    const { container } = render(ExplorerTree, { props: { nodes } });
    const row = container.querySelector('[data-tree-id="lane-1"]') as HTMLElement;
    expect(row.textContent).toContain("Lane");
    expect(row.textContent).toContain("2");
    expect(row.querySelector(".st-badge")).not.toBeNull();
    expect(row.querySelector(".st-badge")?.getAttribute("aria-label")).toBe("2 entities");
  });

  it("should filter the flat index and cap the list at 50 results", async () => {
    const entries: ExplorerSearchEntry[] = Array.from({ length: 60 }, (_, index) => ({
      entityId: `e-${index}`,
      label: `Alpha entity ${index}`,
      path: ["Ingestion"],
      haystack: `alpha entity ${index}`
    }));
    const { container } = render(ExplorerTree, { props: { nodes, entries } });
    const input = container.querySelector('input[type="search"]') as HTMLInputElement;
    await fireEvent.input(input, { target: { value: "alpha" } });
    expect(container.querySelectorAll("[data-explorer-result]")).toHaveLength(50);
    const capped = container.querySelector("[data-explorer-capped]");
    expect(capped?.textContent).toContain("first 50 of 60");
    // The tree itself is gone while a query is active, and comes back when the
    // query is cleared: one filter, no second tree.
    expect(container.querySelector(".st-treeView")).toBeNull();
    await fireEvent.input(input, { target: { value: "" } });
    expect(container.querySelector(".st-treeView")).not.toBeNull();
  });

  it("should list the same entity twice when it sits at two paths", async () => {
    // One entity can be indexed under several paths: the entityId is not a key
    // for a RESULT row, only the pair (entityId, path) is.
    const entries: ExplorerSearchEntry[] = [
      { entityId: "entity-1", label: "Order profile", path: ["Ingestion"], haystack: "order profile ingestion" },
      { entityId: "entity-1", label: "Order profile", path: ["Billing"], haystack: "order profile billing" }
    ];
    const { container } = render(ExplorerTree, { props: { nodes, entries } });
    const input = container.querySelector('input[type="search"]') as HTMLInputElement;
    await fireEvent.input(input, { target: { value: "order" } });
    const results = container.querySelectorAll("[data-explorer-result]");
    expect(results).toHaveLength(2);
    expect(Array.from(results).map((row) => row.textContent)).toEqual([
      expect.stringContaining("Ingestion"),
      expect.stringContaining("Billing")
    ]);
  });

  it("should say so when nothing matches", async () => {
    const { container } = render(ExplorerTree, { props: { nodes } });
    const input = container.querySelector('input[type="search"]') as HTMLInputElement;
    await fireEvent.input(input, { target: { value: "zzz" } });
    expect(container.textContent).toContain("No entity matches this search.");
  });

  it("should reveal a chosen result and select a leaf", async () => {
    const onReveal = vi.fn();
    const onSelect = vi.fn();
    const { container } = render(ExplorerTree, { props: { nodes, onReveal, onSelect } });
    const input = container.querySelector('input[type="search"]') as HTMLInputElement;
    await fireEvent.input(input, { target: { value: "order" } });
    await fireEvent.click(container.querySelector("[data-explorer-result]") as HTMLElement);
    expect(onReveal).toHaveBeenCalledWith("entity-1");

    await fireEvent.input(input, { target: { value: "" } });
    // The tree starts folded at the lane level, so the leaf is revealed first.
    await fireEvent.click(container.querySelector('[data-tree-id="lane-1"]') as HTMLElement);
    const leaf = container.querySelector('[data-tree-id="entity-2"]') as HTMLElement;
    await fireEvent.click(leaf);
    expect(onSelect).toHaveBeenCalledWith("entity-2");
  });
});

describe("EntityInspector — href scheme filter (design §1.A.2)", () => {
  const entity = {
    title: "Order profile",
    kindLabel: "Data model",
    detail: "Synthetic description.",
    properties: [{ label: "Domain", value: "Finance" }],
    provenance: [
      { label: "Source registry", href: "https://registry.test/objects/1" },
      { label: "Index entry", href: "#index-entry", anchor: { label: "§4.2", href: "#section-4-2" } },
      { label: "Broken export", href: "javascript:alert(1)" },
      { label: "Pasted data", href: "data:text/html,<b>x</b>" }
    ],
    slideRefs: [{ label: "Quarterly review, slide 12", href: "#slide-12" }],
    workbookRefs: [{ label: "Cost workbook, sheet 3" }],
    neighbours: [{ entityId: "entity-2", label: "Order history", direction: "out" as const }]
  };

  it("should paint the allowed schemes only, and never a javascript: anchor", () => {
    const { container } = render(EntityInspector, { props: { entity } });
    const hrefs = Array.from(container.querySelectorAll("a")).map((anchor) => anchor.getAttribute("href"));
    expect(hrefs).toContain("https://registry.test/objects/1");
    expect(hrefs).toContain("#index-entry");
    expect(hrefs.some((href) => href?.startsWith("javascript:"))).toBe(false);
    expect(hrefs.some((href) => href?.startsWith("data:"))).toBe(false);
    // The labels survive as text, so nothing disappears from the panel.
    expect(container.textContent).toContain("Broken export");
    expect(container.textContent).toContain("Pasted data");
    expect(container.querySelectorAll("[data-inspector-unlinked]")).toHaveLength(3);
  });

  it("should render every section, in order, plus the labelled empty state", () => {
    const { container, rerender } = render(EntityInspector, { props: { entity } });
    const sections = Array.from(container.querySelectorAll("section h3")).map((heading) => heading.textContent);
    expect(sections).toEqual(["Properties", "Provenance", "Slides", "Workbooks", "Neighbours"]);
    expect(container.textContent).toContain("Finance");
    expect(container.querySelector("[data-inspector-neighbours]")?.textContent).toContain("Order history");

    rerender({ entity: undefined });
    expect(container.textContent).toContain("Select an entity to inspect it.");
  });

  it("should navigate to a neighbour through the callback, not through a raw id", async () => {
    const onNavigate = vi.fn();
    const { container } = render(EntityInspector, { props: { entity, onNavigate } });
    await fireEvent.click(container.querySelector("[data-inspector-neighbour]") as HTMLElement);
    expect(onNavigate).toHaveBeenCalledWith({ entityId: "entity-2" });
  });

  it("should name the neighbour it leads to, with its link label as a hint", () => {
    const linked = {
      ...entity,
      neighbours: [
        { entityId: "entity-2", label: "Order history", direction: "out" as const, linkLabel: "owns" }
      ]
    };
    const { container, getByRole } = render(EntityInspector, { props: { entity: linked } });
    const button = container.querySelector("[data-inspector-neighbour]") as HTMLElement;
    // The destination comes first: "owns" alone never says where the button goes.
    expect(button.textContent).toContain("Order history");
    expect(button.textContent).toContain("owns");
    expect(getByRole("button", { name: /Order history/u })).toBeTruthy();
  });

  it("should paint repeated labels instead of collapsing them", () => {
    // Same label twice is legal data (two sources, two slides, two edges with a
    // different link label): a keyed each on the label throws on it.
    const repeated = {
      ...entity,
      properties: [
        { label: "Source", value: "Registry X" },
        { label: "Source", value: "Registry Y" }
      ],
      provenance: [
        { label: "Registry", href: "https://a.test/1" },
        { label: "Registry", href: "https://b.test/2" }
      ],
      slideRefs: [{ label: "Quarterly review, slide 12" }, { label: "Quarterly review, slide 12" }],
      workbookRefs: [{ label: "Cost workbook, sheet 3" }, { label: "Cost workbook, sheet 3" }],
      neighbours: [
        { entityId: "entity-2", label: "Order history", direction: "out" as const, linkLabel: "owns" },
        { entityId: "entity-2", label: "Order history", direction: "out" as const, linkLabel: "reads" }
      ]
    };
    const { container } = render(EntityInspector, { props: { entity: repeated } });
    expect(container.querySelectorAll("[data-inspector-properties] > div")).toHaveLength(2);
    expect(container.querySelectorAll("[data-inspector-provenance] > li")).toHaveLength(2);
    expect(container.querySelectorAll("[data-inspector-slides] > li")).toHaveLength(2);
    expect(container.querySelectorAll("[data-inspector-workbooks] > li")).toHaveLength(2);
    expect(container.querySelectorAll("[data-inspector-neighbour]")).toHaveLength(2);
    expect(container.textContent).toContain("Registry X");
    expect(container.textContent).toContain("Registry Y");
  });
});
