import { mount } from "@vue/test-utils";
import { afterEach, describe, expect, it, vi } from "vitest";
import OntologyStudio from "./OntologyStudio.vue";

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

describe("Vue OntologyStudio shell (B9)", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("shows the model picker only for more than one model, formatted and disabled while switching", async () => {
    const select = vi.fn();
    const wrapper = mount(OntologyStudio, {
      props: { dataset: populatedDataset("m1"), embedded: true },
    });
    expect(wrapper.find("select").exists()).toBe(false);

    await wrapper.setProps({
      dataset: populatedDataset("m1"),
      embedded: true,
      models: { items: [{ id: "m1", label: "Only", nodeCount: 2 }], pending: false, select },
    });
    expect(wrapper.find("select").exists()).toBe(false);

    await wrapper.setProps({
      dataset: populatedDataset("m2"),
      embedded: true,
      models: twoModels(false, select),
    });
    const picker = wrapper.find("select");
    expect(picker.exists()).toBe(true);
    expect((picker.element as HTMLSelectElement).value).toBe("m2");
    expect((picker.element as HTMLSelectElement).disabled).toBe(false);
    expect(wrapper.find(".st-studio__model-select .st-field__label").text()).toBe("Model");
    expect(wrapper.findAll("select option").map((o) => o.text())).toEqual([
      "Base — 1 node",
      "Extended — 12 nodes",
      "Untotaled",
    ]);

    await wrapper.setProps({
      dataset: populatedDataset("m2"),
      embedded: true,
      models: twoModels(true, select),
    });
    expect((wrapper.find("select").element as HTMLSelectElement).disabled).toBe(true);

    await wrapper.setProps({
      dataset: populatedDataset("m2"),
      embedded: true,
      models: twoModels(false, select),
    });
    await wrapper.find("select").setValue("m1");
    expect(select).toHaveBeenCalledTimes(1);
    expect(select).toHaveBeenCalledWith("m1");
  });

  it("transitions loading -> error -> empty -> populated while keeping the picker available", async () => {
    const select = vi.fn();
    const models = twoModels(false, select);
    const wrapper = mount(OntologyStudio, {
      props: {
        dataset: emptyDataset("m1", "0"),
        embedded: true,
        locale: "fr",
        models,
        load: "loading",
      },
    });

    const loading = wrapper.find(".st-studio__state--loading");
    expect(loading.exists()).toBe(true);
    expect(loading.attributes("role")).toBe("status");
    expect(loading.attributes("aria-live")).toBe("polite");
    expect(loading.text()).toContain("Chargement du graphe de connaissances");
    expect(wrapper.find("aside").exists()).toBe(false);
    expect(wrapper.find("select").exists()).toBe(true);

    await wrapper.setProps({
      dataset: emptyDataset("m1", "0"),
      embedded: true,
      locale: "fr",
      models,
      load: { error: "Network offline" },
    });
    const alert = wrapper.find(".st-studio__state--error");
    expect(alert.exists()).toBe(true);
    expect(alert.attributes("role")).toBe("alert");
    expect(alert.text()).toContain("Impossible de charger le graphe");
    expect(alert.text()).toContain("Network offline");
    expect(wrapper.find("aside").exists()).toBe(false);
    await wrapper.find("select").setValue("m2");
    expect(select).toHaveBeenCalledWith("m2");

    await wrapper.setProps({
      dataset: emptyDataset("m2", "1"),
      embedded: true,
      locale: "fr",
      models,
      load: undefined,
    });
    expect(wrapper.find(".st-studio__state").exists()).toBe(false);
    expect(wrapper.findAll("aside").length).toBe(2);
    const empty = wrapper.find(".st-studio__empty");
    expect(empty.exists()).toBe(true);
    expect(empty.attributes("role")).toBe("status");
    expect(empty.text()).toContain("Aucun nœud à afficher");

    await wrapper.setProps({
      dataset: populatedDataset("m2", "2"),
      embedded: true,
      locale: "fr",
      models,
      load: undefined,
    });
    expect(wrapper.find(".st-studio__state").exists()).toBe(false);
    expect(wrapper.find(".st-studio__empty").exists()).toBe(false);
    expect(wrapper.findAll("aside").length).toBe(2);
  });

  it("keeps filter reset accessible when visibility filters hide all nodes", async () => {
    const wrapper = mount(OntologyStudio, {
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

    const empty = wrapper.find(".st-studio__empty");
    expect(empty.exists()).toBe(true);
    expect(empty.text()).toContain("No nodes to display");
    const reset = wrapper.findAll("button").find((b) => b.text().includes("Reset filters"));
    expect(reset).toBeTruthy();
    await reset!.trigger("click");
    expect(wrapper.find(".st-studio__empty").exists()).toBe(false);
  });
});
