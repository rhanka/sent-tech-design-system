import { cleanup, fireEvent, render, screen } from "@testing-library/preact";
import { afterEach, describe, expect, it, vi } from "vitest";
import { OntologyStudio } from "./index.js";

vi.mock("@sentropic/graph/studio/canvas", () => ({
  attachPart: () => () => {},
}));

const dataset = {
  id: "demo",
  label: "Demo",
  revision: "1",
  graph: {
    nodes: [
      { id: "a", label: "Alpha", type: "Thing", x: 0, y: 0 },
      { id: "b", label: "Beta", type: "Thing", x: 10, y: 0 },
    ],
    links: [],
  },
  queue: {
    items: [{ rowId: "r1", leftId: "a", rightId: "b", shared_terms: ["alpha"] }],
    total: 1,
  },
};

describe("Preact OntologyStudio patch authority (B3)", () => {
  afterEach(() => cleanup());

  it("revoking patch.authorized after mount disables writes without remounting", async () => {
    const run = vi.fn(async () => ({ valid: true, stale: false }));
    const state = { activeView: "reconciliation" as const };
    const { rerender } = render(
      <OntologyStudio dataset={dataset} embedded state={state} patch={{ authorized: true, run }} />,
    );
    const accept = () => screen.getByRole("button", { name: "Accept", exact: true }) as HTMLButtonElement;
    expect(accept().disabled).toBe(false);

    rerender(
      <OntologyStudio dataset={dataset} embedded state={state} patch={{ authorized: false, run }} />,
    );
    expect(accept().disabled).toBe(true);
    await fireEvent.click(accept());
    expect(run).not.toHaveBeenCalled();
  });

  it("propagates late details to the inspector", async () => {
    const state = { focusId: "a", selection: { types: [], communities: [], entities: ["a"] } };
    const { rerender } = render(<OntologyStudio dataset={dataset} embedded state={state} />);
    expect(screen.queryByText("Alpha detail.")).toBeNull();

    rerender(
      <OntologyStudio
        dataset={dataset}
        embedded
        state={state}
        details={{ a: { description: "Alpha detail." } }}
      />,
    );
    expect(screen.getByText("Alpha detail.")).toBeTruthy();
  });
});
