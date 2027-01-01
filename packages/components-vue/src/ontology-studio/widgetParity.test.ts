import { mount } from "@vue/test-utils";
import { afterEach, describe, expect, it, vi } from "vitest";
import OntologyStudio from "./OntologyStudio.vue";
import StudioInspector from "./StudioInspector.vue";

vi.mock("@sentropic/graph/studio/canvas", () => ({
  attachPart: (element: HTMLElement, kind: string, view: any, props: any) => {
    if (kind === "canvas") return () => {};
    const renderSlot = kind === "source" ? props.renderSource : props.renderCitations;
    return renderSlot?.(element, view.controller.model);
  },
}));

const lantern = {
  id: "lantern",
  label: "Lantern",
  node_type: "Component",
  description: "A component.",
  kind: "worker",
  attributes: {
    release_role: "<strong>worker</strong>",
    enabled: false,
    stages: { build: ["run-1", "run-2"], test: "unknown", nested: { secret: "hidden" } },
  },
  path: "modules/lantern",
  references: [{ id: "r1", file: "notes.md" }],
};

describe("Vue Widget parity (B9): properties label", () => {
  it("renders raw property rows once, without a duplicate Properties label", () => {
    const dataset: any = {
      id: "demo",
      label: "Atelier",
      revision: "1",
      graph: { nodes: [lantern], links: [] },
    };
    const wrapper = mount(StudioInspector, {
      props: {
        dataset,
        locale: "fr",
        embedded: true,
        state: {
          focusId: "lantern",
          selection: { types: [], communities: [], entities: ["lantern"] },
        },
      },
    });

    const properties = wrapper.find(".st-studio__properties");
    expect(properties.exists()).toBe(true);
    expect(properties.findAll("dt").map((el) => el.text())).toEqual([
      "release role",
      "enabled",
      "stages",
      "kind",
      "path",
    ]);
    expect(properties.findAll("dd").map((el) => el.text())).toEqual([
      "<strong>worker</strong>",
      "false",
      "build: run-1, run-2\ntest: unknown\nnested: …",
      "worker",
      "modules/lantern",
    ]);
    // Hostile markup stays text.
    expect(properties.find("strong").exists()).toBe(false);
    // Exactly one visible "Propriétés": the section toggle button. The
    // properties widget itself must not repeat the label.
    const toggle = wrapper
      .findAll("button")
      .filter((el) => el.text().trim().startsWith("Propriétés"));
    expect(toggle).toHaveLength(1);
    expect(properties.text()).not.toContain("Propriétés");
  });
});

const graph = {
  nodes: [
    {
      id: "a", label: "Alpha", type: "Component", community_name: "C1", confidence: 0,
      source_file: "docs/a.md",
      citations: [{ source_file: "docs/inline-a.md", quote: "inline a" }],
    },
    {
      id: "b", label: "Beta", type: "Component", community_name: "C1",
      citations: [{ source_file: "docs/b.md", quote: "inline b" }],
    },
  ],
  links: [{ source: "a", target: "b", relation: "uses" }],
};
const details = {
  a: {
    description: "Alpha.",
    citationCount: 3,
    references: [
      { file: "docs/z.md", section: "Intro", quote: "same quote", page: 2 },
      { file: "docs/a.md", section: "Body", quote: "same quote", page: 1 },
      { file: "docs/z.md", quote: "unique" },
    ],
  },
};

describe("Vue Widget parity (B9): current citation passage", () => {
  afterEach(() => {
    delete (Element.prototype as any).scrollIntoView;
  });

  it("marks the current passage and scrolls it once, again after close/reopen", async () => {
    const scrollIntoView = vi.fn();
    (Element.prototype as any).scrollIntoView = scrollIntoView;
    const baseState = {
      focusId: "a",
      selection: { types: [], communities: [], entities: ["a", "b"] },
    };
    const wrapper = mount(OntologyStudio, {
      attachTo: document.body,
      props: {
        dataset: { id: "demo", label: "Atelier", revision: "1", graph },
        embedded: true,
        locale: "en",
        details,
        renderSource: (element: HTMLElement, ctx: any) => {
          element.textContent = `source:${ctx.state.source.id}`;
          return () => {};
        },
        state: { ...baseState, source: { owner: "a", id: "a#2", scope: "entity" } },
      },
    });

    const current = wrapper.find("[data-cite-current='true']");
    expect(current.exists()).toBe(true);
    expect(current.attributes("data-cite-key")).toBe("a#a#2");
    expect(current.attributes("aria-current")).toBe("true");
    expect(current.text()).toContain("same quote");
    expect(wrapper.findAll("[data-cite-current='true']")).toHaveLength(1);
    await vi.waitFor(() => expect(scrollIntoView).toHaveBeenCalledTimes(1));
    expect(scrollIntoView).toHaveBeenCalledWith({ block: "nearest" });

    // Host round-trip with the same source: no second scroll.
    await wrapper.setProps({
      state: { ...baseState, source: { owner: "a", id: "a#2", scope: "entity" } },
    });
    expect(scrollIntoView).toHaveBeenCalledTimes(1);

    // Close, then reopen the same passage: scrolls again.
    await wrapper.setProps({ state: { ...baseState, source: null } });
    await wrapper.setProps({
      state: { ...baseState, source: { owner: "a", id: "a#2", scope: "entity" } },
    });
    await vi.waitFor(() => expect(scrollIntoView).toHaveBeenCalledTimes(2));
  });

  it("M1: a fresh studio instance scrolls the same passage again (key is per-instance)", async () => {
    const scrollIntoView = vi.fn();
    (Element.prototype as any).scrollIntoView = scrollIntoView;
    const props = {
      dataset: { id: "demo", label: "Atelier", revision: "1", graph },
      embedded: true,
      locale: "en",
      details,
      renderSource: (element: HTMLElement, ctx: any) => {
        element.textContent = `source:${ctx.state.source.id}`;
        return () => {};
      },
      state: {
        focusId: "a",
        selection: { types: [], communities: [], entities: ["a", "b"] },
        source: { owner: "a", id: "a#1", scope: "entity" },
      },
    };
    const first = mount(OntologyStudio, { attachTo: document.body, props });
    await vi.waitFor(() => expect(scrollIntoView).toHaveBeenCalledTimes(1));
    // Unmount while the viewer is still open: no close ever resets the key.
    first.unmount();
    const second = mount(OntologyStudio, { attachTo: document.body, props });
    await vi.waitFor(() => expect(scrollIntoView).toHaveBeenCalledTimes(2));
    second.unmount();
  });
});
