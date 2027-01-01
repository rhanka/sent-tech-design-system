import { cleanup, fireEvent, render } from "@testing-library/preact";
import { afterEach, describe, expect, it, vi } from "vitest";
import { OntologyStudio } from "./index.js";

// Adapter-level pins for the three contract cases (revue-studio2 section 2):
// core behaviour is covered in packages/graph tests; here only the Preact
// propagation/rendering of each case is asserted.
const hoisted = vi.hoisted(() => ({ canvasMounts: 0 }));

vi.mock("@sentropic/graph/studio/canvas", () => ({
  attachPart: (_element: HTMLElement, kind: string) => {
    if (kind === "canvas") hoisted.canvasMounts += 1;
    return () => {};
  },
}));

const graph = (version?: string) => ({
  nodes: [
    { id: "a", label: "Alpha", type: "Widget", community_name: "C1", x: 0, y: 0, ...(version ? { version } : {}) },
    { id: "b", label: "Beta", type: "Widget", community_name: "C1", x: 10, y: 0 },
  ],
  links: [{ source: "a", target: "b", relation: "expose" }],
});
const queue = { items: [{ rowId: "r1", leftId: "a", rightId: "b" }], total: 1 };
const windowDataset = (extra: object = {}) => ({ id: "demo", label: "Demo", revision: "same", graph: graph(), ...extra });
const fullDataset = (extra: object = {}) => ({ id: "demo", label: "Demo", revision: "same", graph: graph("v2"), queue, ...extra });

const buttonsByText = (container: HTMLElement, text: string) =>
  [...container.querySelectorAll("button")].filter((b) => b.textContent?.trim() === text);

describe("Preact OntologyStudio contract cases", () => {
  afterEach(() => { cleanup(); hoisted.canvasMounts = 0; });

  it("case 1: same id+revision new object updates properties and search, without remounting", async () => {
    const state = { focusId: "a", selection: { types: [], communities: [], entities: ["a"] } };
    const { container, rerender } = render(
      <OntologyStudio dataset={windowDataset()} embedded state={state} />,
    );
    expect(hoisted.canvasMounts).toBe(1);
    expect(container.textContent).not.toContain("v2");

    const freshSearch = vi.fn(async () => ({ results: [{ id: "a", label: "Alpha", quote: "found alpha" }] }));
    rerender(<OntologyStudio dataset={fullDataset({ search: freshSearch })} embedded state={state} />);
    expect(hoisted.canvasMounts).toBe(1);
    expect(container.querySelector(".st-studio__properties")?.textContent).toContain("v2");

    rerender(
      <OntologyStudio
        dataset={fullDataset({ search: freshSearch })} embedded
        state={{ ...state, activeView: "answer", question: "alpha" }}
      />,
    );
    // The panel submit button also reads "Search" (the header tab comes first).
    await fireEvent.click(buttonsByText(container, "Search").at(-1)!);
    await vi.waitFor(() => expect(freshSearch).toHaveBeenCalledTimes(1));
    await vi.waitFor(() => expect(container.textContent).toContain("found alpha"));
  });

  it.each([
    ["valid:false", { valid: false, stale: false, message: "Profile hash mismatch" }],
    ["stale:true", { valid: false, stale: true, message: "Graph changed underneath" }],
  ] as const)("case 2: patch.run %s shows the host message and keeps the row", async (_name, result) => {
    const run = vi.fn(async () => result);
    const { container } = render(
      <OntologyStudio
        dataset={fullDataset()} embedded
        state={{ activeView: "reconciliation" }}
        patch={{ authorized: true, run }}
      />,
    );
    await fireEvent.click(buttonsByText(container, "Accept")[0]);
    await vi.waitFor(() => expect(container.textContent).toContain(result.message));
    expect(run).toHaveBeenCalledWith({ rowId: "r1", stage: "apply", verdict: "accept" }, expect.any(AbortSignal));
    expect(container.textContent).toContain("Failed · 1");
    expect(buttonsByText(container, "Alpha ↔ Beta").length).toBeGreaterThan(0);
  });

  it("case 3: a queue supplied after first display replaces 'unavailable'", async () => {
    const state = { activeView: "reconciliation" as const };
    const { container, rerender } = render(
      <OntologyStudio dataset={windowDataset()} embedded state={state} />,
    );
    expect(container.textContent).toContain("Candidate queue unavailable");

    rerender(<OntologyStudio dataset={fullDataset()} embedded state={state} />);
    expect(container.textContent).not.toContain("Candidate queue unavailable");
    expect(container.textContent).toContain("Candidates · 1");
    expect(buttonsByText(container, "Alpha ↔ Beta").length).toBeGreaterThan(0);
  });
});
