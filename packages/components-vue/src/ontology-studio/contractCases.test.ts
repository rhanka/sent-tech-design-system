import { mount } from "@vue/test-utils";
import { afterEach, describe, expect, it, vi } from "vitest";
import OntologyStudio from "./OntologyStudio.vue";

// Adapter-level pins for the three contract cases (revue-studio2 section 2):
// core behaviour is covered in packages/graph tests; here only the Vue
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

const buttonsByText = (wrapper: any, text: string) =>
  wrapper.findAll("button").filter((b: any) => b.text().trim() === text);

describe("Vue OntologyStudio contract cases", () => {
  afterEach(() => { hoisted.canvasMounts = 0; });

  it("case 1: same id+revision new object updates properties and search, without remounting", async () => {
    const state = { focusId: "a", selection: { types: [], communities: [], entities: ["a"] } };
    const wrapper = mount(OntologyStudio, { props: { dataset: windowDataset(), embedded: true, state } });
    expect(hoisted.canvasMounts).toBe(1);
    expect(wrapper.text()).not.toContain("v2");

    const freshSearch = vi.fn(async () => ({ results: [{ id: "a", label: "Alpha", quote: "found alpha" }] }));
    await wrapper.setProps({ dataset: fullDataset({ search: freshSearch }), state });
    await wrapper.vm.$nextTick(); await wrapper.vm.$nextTick();
    expect(hoisted.canvasMounts).toBe(1);
    expect(wrapper.find(".st-studio__properties").text()).toContain("v2");

    await wrapper.setProps({
      dataset: fullDataset({ search: freshSearch }),
      state: { ...state, activeView: "answer", question: "alpha" },
    });
    await wrapper.vm.$nextTick(); await wrapper.vm.$nextTick();
    // The panel submit button also reads "Search" (the header tab comes first).
    await buttonsByText(wrapper, "Search").at(-1).trigger("click");
    await vi.waitFor(() => expect(freshSearch).toHaveBeenCalledTimes(1));
    await vi.waitFor(() => expect(wrapper.text()).toContain("found alpha"));
  });

  it.each([
    ["valid:false", { valid: false, stale: false, message: "Profile hash mismatch" }],
    ["stale:true", { valid: false, stale: true, message: "Graph changed underneath" }],
  ] as const)("case 2: patch.run %s shows the host message and keeps the row", async (_name, result) => {
    const run = vi.fn(async () => result);
    const wrapper = mount(OntologyStudio, {
      props: {
        dataset: fullDataset(), embedded: true,
        state: { activeView: "reconciliation" },
        patch: { authorized: true, run },
      },
    });
    await buttonsByText(wrapper, "Accept")[0].trigger("click");
    await vi.waitFor(() => expect(wrapper.text()).toContain(result.message));
    expect(run).toHaveBeenCalledWith({ rowId: "r1", stage: "apply", verdict: "accept" }, expect.any(AbortSignal));
    expect(wrapper.text()).toContain("Failed · 1");
    expect(buttonsByText(wrapper, "Alpha ↔ Beta").length).toBeGreaterThan(0);
  });

  it("case 3: a queue supplied after first display replaces 'unavailable'", async () => {
    const state = { activeView: "reconciliation" };
    const wrapper = mount(OntologyStudio, { props: { dataset: windowDataset(), embedded: true, state } });
    expect(wrapper.text()).toContain("Candidate queue unavailable");

    await wrapper.setProps({ dataset: fullDataset(), state });
    await wrapper.vm.$nextTick(); await wrapper.vm.$nextTick();
    expect(wrapper.text()).not.toContain("Candidate queue unavailable");
    expect(wrapper.text()).toContain("Candidates · 1");
    expect(buttonsByText(wrapper, "Alpha ↔ Beta").length).toBeGreaterThan(0);
  });
});
