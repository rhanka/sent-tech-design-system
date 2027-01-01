import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { cleanup, fireEvent, render } from "@testing-library/svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import OntologyStudio from "./OntologyStudio.svelte";

const hoisted = vi.hoisted(() => ({ canvasMounts: 0 }));

vi.mock("@sentropic/graph/studio/canvas", () => ({
  attachPart: (_element: HTMLElement, kind: string) => {
    if (kind === "canvas") hoisted.canvasMounts += 1;
    return () => {};
  },
}));

const here = dirname(fileURLToPath(import.meta.url));
const studioCssPath = resolve(here, "../../../../graph/src/studio/studio.css");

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

describe("OntologyStudio shell", () => {
  afterEach(() => { cleanup(); hoisted.canvasMounts = 0; });
  it.each([
    { name: "embedded", embedded: true },
    { name: "full", embedded: false },
  ])("shows the model picker only for more than one model ($name)", async ({ embedded }) => {
    const select = vi.fn();
    const { container, rerender } = render(OntologyStudio, {
      props: {
        dataset: populatedDataset("m1"),
        embedded,
      },
    });
    expect(container.querySelector("select")).toBeNull();

    await rerender({
      props: {
        dataset: populatedDataset("m1"),
        embedded,
        models: { items: [], pending: false, select },
      },
    });
    expect(container.querySelector("select")).toBeNull();

    await rerender({
      props: {
        dataset: populatedDataset("m1"),
        embedded,
        models: { items: [{ id: "m1", label: "Only", nodeCount: 2 }], pending: false, select },
      },
    });
    expect(container.querySelector("select")).toBeNull();

    await rerender({
      props: {
        dataset: populatedDataset("m2"),
        embedded,
        models: twoModels(false, select),
      },
    });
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

    await rerender({
      props: {
        dataset: populatedDataset("m2"),
        embedded,
        models: twoModels(true, select),
      },
    });
    expect((container.querySelector("select") as HTMLSelectElement).disabled).toBe(true);

    await rerender({
      props: {
        dataset: populatedDataset("m2"),
        embedded,
        models: twoModels(false, select),
      },
    });
    const enabledPicker = container.querySelector("select") as HTMLSelectElement;
    expect(enabledPicker.disabled).toBe(false);

    await fireEvent.change(enabledPicker, { target: { value: "m1" } });
    expect(select).toHaveBeenCalledTimes(1);
    expect(select).toHaveBeenCalledWith("m1");
  });

  it("uses French labels when locale is fr and English by default", async () => {
    const select = vi.fn();
    const { container, rerender } = render(OntologyStudio, {
      props: {
        dataset: emptyDataset("m1"),
        embedded: true,
        models: twoModels(false, select),
      },
    });
    expect(container.querySelector(".st-studio__model-select .st-field__label")?.textContent).toBe("Model");
    expect([...container.querySelector("select")!.options].map((o) => o.textContent)).toEqual([
      "Base — 1 node",
      "Extended — 12 nodes",
      "Untotaled",
    ]);
    expect(container.querySelector(".st-studio__empty")?.textContent).toContain("No nodes to display");

    await rerender({
      props: {
        dataset: emptyDataset("m1"),
        locale: "fr",
        embedded: true,
        models: twoModels(false, select),
      },
    });
    expect(container.querySelector(".st-studio__model-select .st-field__label")?.textContent).toBe("Modèle");
    expect([...container.querySelector("select")!.options].map((o) => o.textContent)).toEqual([
      "Base — 1 nœud",
      "Extended — 12 nœuds",
      "Untotaled",
    ]);
    expect(container.querySelector(".st-studio__empty")?.textContent).toContain("Aucun nœud à afficher");
  });

  it.each([
    { name: "embedded", embedded: true },
    { name: "full", embedded: false },
  ])("transitions loading -> error -> empty -> populated while keeping the picker available ($name)", async ({ embedded }) => {
    const select = vi.fn();
    const models = twoModels(false, select);
    const { container, rerender } = render(OntologyStudio, {
      props: {
        dataset: emptyDataset("m1", "0"),
        embedded,
        locale: "fr",
        models,
        load: "loading",
      },
    });

    const loading = container.querySelector(".st-studio__state--loading");
    expect(loading?.getAttribute("role")).toBe("status");
    expect(loading?.getAttribute("aria-live")).toBe("polite");
    expect(loading?.textContent).toContain("Chargement du graphe de connaissances");
    expect(container.querySelector("aside")).toBeNull();
    expect(container.querySelector(".st-studio__host")).toBeNull();
    expect(container.querySelector("select")).toBeTruthy();

    await rerender({
      props: {
        dataset: emptyDataset("m1", "0"),
        embedded,
        locale: "fr",
        models,
        load: { error: "Network offline" },
      },
    });
    const alert = container.querySelector(".st-studio__state--error");
    expect(alert?.getAttribute("role")).toBe("alert");
    expect(alert?.textContent).toContain("Impossible de charger le graphe");
    expect(alert?.textContent).toContain("Network offline");
    expect(container.querySelector("aside")).toBeNull();
    const errorPicker = container.querySelector("select") as HTMLSelectElement;
    expect(errorPicker).toBeTruthy();
    expect(errorPicker.disabled).toBe(false);
    await fireEvent.change(errorPicker, { target: { value: "m2" } });
    expect(select).toHaveBeenCalledTimes(1);
    expect(select).toHaveBeenCalledWith("m2");

    await rerender({
      props: {
        dataset: emptyDataset("m2", "1"),
        embedded,
        locale: "fr",
        models,
        load: undefined,
      },
    });
    expect(container.querySelector(".st-studio__state")).toBeNull();
    expect(container.querySelectorAll("aside").length).toBe(2);
    const empty = container.querySelector(".st-studio__empty");
    expect(empty?.getAttribute("role")).toBe("status");
    expect(empty?.textContent).toContain("Aucun nœud à afficher");

    await rerender({
      props: {
        dataset: populatedDataset("m2", "2"),
        embedded,
        locale: "fr",
        models,
        load: undefined,
      },
    });
    expect(container.querySelector(".st-studio__state")).toBeNull();
    expect(container.querySelector(".st-studio__empty")).toBeNull();
    expect(container.querySelectorAll("aside").length).toBe(2);
  });

  it("keeps filter reset accessible when visibility filters hide all nodes and preserves source overlay", async () => {
    const { container, rerender } = render(OntologyStudio, {
      props: {
        dataset: populatedDataset("m1", "r1"),
        embedded: true,
        locale: "en",
        state: {
          activeView: "workspace",
          options: {
            groupBy: { grouped: [] },
            visibility: { hidden: ["type:Component", "type:Service"], solo: [] },
            showWeakLinks: true,
            timeCursor: null,
          },
        },
      },
    });

    const empty = container.querySelector(".st-studio__empty");
    expect(empty?.textContent).toContain("No nodes to display");
    const resetButton = [...empty!.querySelectorAll("button")].find((b) =>
      b.textContent?.includes("Reset filters"),
    );
    expect(resetButton).toBeTruthy();
    await fireEvent.click(resetButton!);
    expect(container.querySelector(".st-studio__empty")).toBeNull();

    await rerender({
      props: {
        dataset: populatedDataset("m1", "r2"),
        embedded: true,
        locale: "en",
        state: {
          activeView: "workspace",
          focusId: "a",
          selection: { types: [], communities: [], entities: ["a"] },
          source: { owner: "a", id: "a#1", scope: "entity" },
        },
      },
    });
    expect(container.querySelector(".st-studio__source")).toBeTruthy();
    const mainChild = container.querySelector(".st-studio__main > div") as (HTMLElement & { inert?: boolean }) | null;
    expect(mainChild).toBeTruthy();
    expect(mainChild!.inert || mainChild!.hasAttribute("inert")).toBe(true);
  });

  it("follows a new dataset object with the SAME id and revision, without remounting", async () => {
    const onIntent = vi.fn();
    const state = {
      focusId: "a",
      selection: { types: ["Component"], communities: [], entities: [] as string[] },
    };
    const { container, rerender } = render(OntologyStudio, {
      props: { dataset: populatedDataset("m1", "1"), embedded: true, state, onIntent },
    });
    expect(hoisted.canvasMounts).toBe(1);
    expect(container.textContent).toContain("2 nodes");

    const full = populatedDataset("m1", "1");
    full.graph.nodes.push({ id: "c", label: "Gamma", node_type: "Component", x: 80, y: 10 } as never);
    // Same id AND same revision ("1"): only the dataset object changed.
    await rerender({ props: { dataset: full, embedded: true, state, onIntent } });

    expect(hoisted.canvasMounts).toBe(1);
    expect(container.textContent).toContain("3 nodes");
    expect(container.textContent).toContain("Gamma");
  });

  it("uses square corners, header wrapping, and keeps backend button clickable in studio.css", () => {
    const css = readFileSync(studioCssPath, "utf8");
    expect(css).not.toContain("var(--st-radius-md");
    expect(css).toContain("border-radius: 0;");
    expect(css).toContain(".st-studio .st-appChrome__header .st-appHeader__bar");
    expect(css).toContain("flex-wrap: wrap;");
    expect(css).not.toMatch(/\.st-studio__backend[^{]*\{\s*pointer-events:\s*none/);
    expect(css).toMatch(/\.st-studio__backend\s*\{[^}]*pointer-events:\s*auto/);
  });
});
