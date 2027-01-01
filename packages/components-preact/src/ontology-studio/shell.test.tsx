import { cleanup, fireEvent, render } from "@testing-library/preact";
import { afterEach, describe, expect, it, vi } from "vitest";
import { OntologyStudio } from "./index.js";

vi.mock("@sentropic/graph/studio/canvas", () => ({
  attachPart: () => () => {},
}));

const populatedDataset = (modelId = "m1", revision = "1") => ({
  id: "demo",
  label: "Atelier",
  revision,
  modelId,
  graph: {
    nodes: [
      { id: "a", label: "Alpha", node_type: "Component", x: 0, y: 0 },
      { id: "b", label: "Beta", node_type: "Service", x: 40, y: 20 },
    ],
    links: [{ source: "a", target: "b", relation: "calls" }],
  },
});

const emptyDataset = (modelId = "m1", revision = "empty") => ({
  id: "demo",
  label: "Atelier",
  revision,
  modelId,
  graph: { nodes: [], links: [] },
});

const twoModels = (pending = false, select = vi.fn()) => ({
  items: [
    { id: "m1", label: "Base", nodeCount: 1 },
    { id: "m2", label: "Extended", nodeCount: 12 },
    { id: "m3", label: "Untotaled" },
  ],
  pending,
  select,
});

describe("Preact OntologyStudio shell (B9)", () => {
  afterEach(() => cleanup());

  it("shows the model picker only for more than one model, formatted and disabled while switching", async () => {
    const select = vi.fn();
    const { container, rerender } = render(
      <OntologyStudio dataset={populatedDataset("m1")} embedded />,
    );
    expect(container.querySelector("select")).toBeNull();

    rerender(
      <OntologyStudio
        dataset={populatedDataset("m1")}
        embedded
        models={{ items: [{ id: "m1", label: "Only", nodeCount: 2 }], pending: false, select }}
      />,
    );
    expect(container.querySelector("select")).toBeNull();

    rerender(
      <OntologyStudio dataset={populatedDataset("m2")} embedded models={twoModels(false, select)} />,
    );
    const picker = container.querySelector("select") as HTMLSelectElement;
    expect(picker).toBeTruthy();
    expect(picker.value).toBe("m2");
    expect(picker.disabled).toBe(false);
    expect(container.querySelector(".st-studio__model-select .st-field__label")?.textContent).toBe("Model");
    expect([...picker.options].map((o) => o.textContent)).toEqual([
      "Base — 1 node",
      "Extended — 12 nodes",
      "Untotaled",
    ]);

    rerender(
      <OntologyStudio dataset={populatedDataset("m2")} embedded models={twoModels(true, select)} />,
    );
    expect((container.querySelector("select") as HTMLSelectElement).disabled).toBe(true);

    rerender(
      <OntologyStudio dataset={populatedDataset("m2")} embedded models={twoModels(false, select)} />,
    );
    await fireEvent.change(container.querySelector("select")!, { target: { value: "m1" } });
    expect(select).toHaveBeenCalledTimes(1);
    expect(select).toHaveBeenCalledWith("m1");
  });

  it("transitions loading -> error -> empty -> populated while keeping the picker available", async () => {
    const select = vi.fn();
    const models = twoModels(false, select);
    const { container, rerender } = render(
      <OntologyStudio dataset={emptyDataset("m1", "0")} embedded locale="fr" models={models} load="loading" />,
    );

    const loading = container.querySelector(".st-studio__state--loading");
    expect(loading?.getAttribute("role")).toBe("status");
    expect(loading?.getAttribute("aria-live")).toBe("polite");
    expect(loading?.textContent).toContain("Chargement du graphe de connaissances");
    expect(container.querySelector("aside")).toBeNull();
    expect(container.querySelector("select")).toBeTruthy();

    rerender(
      <OntologyStudio
        dataset={emptyDataset("m1", "0")}
        embedded
        locale="fr"
        models={models}
        load={{ error: "Network offline" }}
      />,
    );
    const alert = container.querySelector(".st-studio__state--error");
    expect(alert?.getAttribute("role")).toBe("alert");
    expect(alert?.textContent).toContain("Impossible de charger le graphe");
    expect(alert?.textContent).toContain("Network offline");
    expect(container.querySelector("aside")).toBeNull();
    await fireEvent.change(container.querySelector("select")!, { target: { value: "m2" } });
    expect(select).toHaveBeenCalledTimes(1);
    expect(select).toHaveBeenCalledWith("m2");

    rerender(
      <OntologyStudio dataset={emptyDataset("m2", "1")} embedded locale="fr" models={models} />,
    );
    expect(container.querySelector(".st-studio__state")).toBeNull();
    expect(container.querySelectorAll("aside").length).toBe(2);
    const empty = container.querySelector(".st-studio__empty");
    expect(empty?.getAttribute("role")).toBe("status");
    expect(empty?.textContent).toContain("Aucun nœud à afficher");

    rerender(
      <OntologyStudio dataset={populatedDataset("m2", "2")} embedded locale="fr" models={models} />,
    );
    expect(container.querySelector(".st-studio__state")).toBeNull();
    expect(container.querySelector(".st-studio__empty")).toBeNull();
    expect(container.querySelectorAll("aside").length).toBe(2);
  });

  it("keeps filter reset accessible when visibility filters hide all nodes", async () => {
    const { container } = render(
      <OntologyStudio
        dataset={populatedDataset("m1", "r1")}
        embedded
        locale="en"
        state={{
          activeView: "workspace",
          options: {
            groupBy: { grouped: [] },
            visibility: { hidden: ["type:Component", "type:Service"], solo: [] },
            showWeakLinks: true,
            timeCursor: null,
          },
        }}
      />,
    );
    const empty = container.querySelector(".st-studio__empty");
    expect(empty?.textContent).toContain("No nodes to display");
    const reset = [...empty!.querySelectorAll("button")].find((b) =>
      b.textContent?.includes("Reset filters"),
    );
    expect(reset).toBeTruthy();
    await fireEvent.click(reset!);
    expect(container.querySelector(".st-studio__empty")).toBeNull();
  });
});
