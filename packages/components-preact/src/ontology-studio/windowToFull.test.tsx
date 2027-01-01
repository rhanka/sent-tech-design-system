import { cleanup, fireEvent, render, screen } from "@testing-library/preact";
import { afterEach, describe, expect, it, vi } from "vitest";
import { OntologyStudio } from "./index.js";

const hoisted = vi.hoisted(() => ({ canvasMounts: 0 }));

vi.mock("@sentropic/graph/studio/canvas", () => ({
  attachPart: (_element: HTMLElement, kind: string) => {
    if (kind === "canvas") hoisted.canvasMounts += 1;
    return () => {};
  },
}));

const nodes = [
  { id: "a", label: "Alpha", type: "Widget", community_name: "C1", x: 0, y: 0 },
  { id: "b", label: "Beta", type: "Widget", community_name: "C1", x: 10, y: 0 },
];
const windowDataset = {
  id: "demo",
  label: "Demo",
  revision: "window",
  graph: { nodes, links: [{ source: "a", target: "b", relation: "expose" }] },
};
const fullDataset = {
  id: "demo",
  label: "Demo",
  revision: "full",
  graph: {
    nodes: [...nodes, { id: "c", label: "Gamma", type: "Gadget", community_name: "C2", x: 20, y: 0 }],
    links: [
      { source: "a", target: "b", relation: "expose" },
      { source: "b", target: "c", relation: "expose" },
    ],
  },
};
const initialState = {
  focusId: "a",
  selection: { types: [], communities: [], entities: ["a"] },
  options: { groupBy: { grouped: ["community:C1"] } },
};

describe("Preact OntologyStudio window-to-full", () => {
  afterEach(() => {
    cleanup();
    hoisted.canvasMounts = 0;
  });

  it("keeps selection, grouping and canvas across a dataset revision swap", async () => {
    const onIntent = vi.fn();
    const { rerender } = render(
      <OntologyStudio dataset={windowDataset} embedded state={initialState} onIntent={onIntent} />,
    );
    expect(hoisted.canvasMounts).toBe(1);
    expect(screen.getByText(/1 node · 0 links/)).toBeTruthy();
    expect(screen.getByTitle("C1 · Grouped")).toBeTruthy();

    await fireEvent.click(screen.getByRole("button", { name: "Widget" }));
    const saved = onIntent.mock.calls.at(-1)?.[1];
    expect(saved.selection.types).toEqual(["Widget"]);

    rerender(
      <OntologyStudio dataset={fullDataset} embedded state={saved} onIntent={onIntent} />,
    );

    // No remount: the canvas (and its camera) was never recreated.
    expect(hoisted.canvasMounts).toBe(1);
    expect(screen.getByText(/2 nodes · 1 link/)).toBeTruthy();
    // Grouping carried in state still applies after the swap.
    expect(screen.getByTitle("C1 · Grouped")).toBeTruthy();

    await fireEvent.click(screen.getByRole("button", { name: "Gadget" }));
    const next = onIntent.mock.calls.at(-1)?.[1];
    expect(next.selection.types).toEqual(expect.arrayContaining(["Widget", "Gadget"]));
    expect(next.selection.entities).toEqual(["a"]);
    expect(next.options.groupBy.grouped).toContain("community:C1");
  });

  it("follows a new dataset object with the SAME id and revision, without remounting", async () => {
    const onIntent = vi.fn();
    const { rerender } = render(
      <OntologyStudio dataset={windowDataset} embedded state={initialState} onIntent={onIntent} />,
    );
    expect(hoisted.canvasMounts).toBe(1);

    await fireEvent.click(screen.getByRole("button", { name: "Widget" }));
    const saved = onIntent.mock.calls.at(-1)?.[1];

    // Same id AND same revision as the window dataset: only the object changed.
    rerender(
      <OntologyStudio dataset={{ ...fullDataset, revision: "window" }} embedded state={saved} onIntent={onIntent} />,
    );

    expect(hoisted.canvasMounts).toBe(1);
    expect(screen.getByText(/2 nodes · 1 link/)).toBeTruthy();

    await fireEvent.click(screen.getByRole("button", { name: "Gadget" }));
    const next = onIntent.mock.calls.at(-1)?.[1];
    expect(next.selection.types).toEqual(expect.arrayContaining(["Widget", "Gadget"]));
    expect(next.selection.entities).toEqual(["a"]);
  });
});
