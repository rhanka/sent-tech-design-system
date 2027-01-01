import { mount } from "@vue/test-utils";
import { afterEach, describe, expect, it, vi } from "vitest";
import OntologyStudio from "./OntologyStudio.vue";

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

const buttonByText = (wrapper: any, text: string) =>
  wrapper.findAll("button").find((b: any) => b.text().trim() === text);

describe("Vue OntologyStudio window-to-full", () => {
  afterEach(() => {
    hoisted.canvasMounts = 0;
  });

  it("keeps selection, grouping and canvas across a dataset revision swap", async () => {
    const onIntent = vi.fn();
    const wrapper = mount(OntologyStudio, {
      props: { dataset: windowDataset, embedded: true, state: initialState, onIntent },
    });
    expect(hoisted.canvasMounts).toBe(1);
    expect(wrapper.text()).toContain("1 group");
    expect(wrapper.find('[title="C1 · Grouped"]').exists()).toBe(true);

    await buttonByText(wrapper, "Widget").trigger("click");
    const saved = onIntent.mock.calls.at(-1)?.[1];
    expect(saved.selection.types).toEqual(["Widget"]);

    await wrapper.setProps({ dataset: fullDataset, state: saved });
    await wrapper.vm.$nextTick();
    await wrapper.vm.$nextTick();

    // No remount: the canvas (and its camera) was never recreated.
    expect(hoisted.canvasMounts).toBe(1);
    expect(wrapper.text()).toContain("2 groups");
    expect(wrapper.text()).toContain("Entities · 3");
    expect(wrapper.find('[title="C1 · Grouped"]').exists()).toBe(true);

    await buttonByText(wrapper, "Gadget").trigger("click");
    const next = onIntent.mock.calls.at(-1)?.[1];
    expect(next.selection.types).toEqual(expect.arrayContaining(["Widget", "Gadget"]));
    expect(next.selection.entities).toEqual(["a"]);
    expect(next.options.groupBy.grouped).toContain("community:C1");
  });

  it("follows a new dataset object with the SAME id and revision, without remounting", async () => {
    const onIntent = vi.fn();
    const wrapper = mount(OntologyStudio, {
      props: { dataset: windowDataset, embedded: true, state: initialState, onIntent },
    });
    expect(hoisted.canvasMounts).toBe(1);
    await buttonByText(wrapper, "Widget").trigger("click");
    const saved = onIntent.mock.calls.at(-1)?.[1];

    // Same id AND same revision as the window dataset: only the object changed.
    await wrapper.setProps({ dataset: { ...fullDataset, revision: "window" }, state: saved });
    await wrapper.vm.$nextTick();
    await wrapper.vm.$nextTick();

    expect(hoisted.canvasMounts).toBe(1);
    expect(wrapper.text()).toContain("Entities · 3");
    await buttonByText(wrapper, "Gadget").trigger("click");
    const next = onIntent.mock.calls.at(-1)?.[1];
    expect(next.selection.types).toEqual(expect.arrayContaining(["Widget", "Gadget"]));
    expect(next.selection.entities).toEqual(["a"]);
  });
});
