import { cleanup, render } from "@testing-library/preact";
import { afterEach, describe, expect, it, vi } from "vitest";
import { OntologyStudio, StudioInspector } from "./index.js";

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

describe("Preact Widget parity (B9): properties label", () => {
  afterEach(() => cleanup());

  it("renders raw property rows once, without a duplicate Properties label", () => {
    const dataset: any = {
      id: "demo",
      label: "Atelier",
      revision: "1",
      graph: { nodes: [lantern], links: [] },
    };
    const { container } = render(
      <StudioInspector
        dataset={dataset}
        locale="fr"
        embedded
        state={{
          focusId: "lantern",
          selection: { types: [], communities: [], entities: ["lantern"] },
        }}
      />,
    );

    const properties = container.querySelector(".st-studio__properties");
    expect(properties).toBeTruthy();
    expect([...properties!.querySelectorAll("dt")].map((el) => el.textContent)).toEqual([
      "release role",
      "enabled",
      "stages",
      "kind",
      "path",
    ]);
    expect([...properties!.querySelectorAll("dd")].map((el) => el.textContent)).toEqual([
      "<strong>worker</strong>",
      "false",
      "build: run-1, run-2\ntest: unknown\nnested: …",
      "worker",
      "modules/lantern",
    ]);
    expect(properties!.querySelector("strong")).toBeNull();
    const toggle = [...container.querySelectorAll("button")].filter((b) =>
      b.textContent?.trim().startsWith("Propriétés"),
    );
    expect(toggle).toHaveLength(1);
    expect(properties!.textContent).not.toContain("Propriétés");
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

describe("Preact Widget parity (B9): current citation passage", () => {
  afterEach(() => {
    cleanup();
    delete (Element.prototype as any).scrollIntoView;
  });

  it("marks the current passage and scrolls it once, again after close/reopen", async () => {
    const scrollIntoView = vi.fn();
    (Element.prototype as any).scrollIntoView = scrollIntoView;
    const baseState = {
      focusId: "a",
      selection: { types: [], communities: [], entities: ["a", "b"] },
    };
    const renderSource = (element: HTMLElement, ctx: any) => {
      element.textContent = `source:${ctx.state.source.id}`;
      return () => {};
    };
    const { container, rerender } = render(
      <OntologyStudio
        dataset={{ id: "demo", label: "Atelier", revision: "1", graph }}
        embedded
        locale="en"
        details={details}
        renderSource={renderSource}
        state={{ ...baseState, source: { owner: "a", id: "a#2", scope: "entity" } }}
      />,
    );

    const current = container.querySelector("[data-cite-current='true']");
    expect(current?.getAttribute("data-cite-key")).toBe("a#a#2");
    expect(current?.getAttribute("aria-current")).toBe("true");
    expect(current?.textContent).toContain("same quote");
    expect(container.querySelectorAll("[data-cite-current='true']")).toHaveLength(1);
    await vi.waitFor(() => expect(scrollIntoView).toHaveBeenCalledTimes(1));
    expect(scrollIntoView).toHaveBeenCalledWith({ block: "nearest" });

    rerender(
      <OntologyStudio
        dataset={{ id: "demo", label: "Atelier", revision: "1", graph }}
        embedded
        locale="en"
        details={details}
        renderSource={renderSource}
        state={{ ...baseState, source: { owner: "a", id: "a#2", scope: "entity" } }}
      />,
    );
    expect(scrollIntoView).toHaveBeenCalledTimes(1);

    rerender(
      <OntologyStudio
        dataset={{ id: "demo", label: "Atelier", revision: "1", graph }}
        embedded
        locale="en"
        details={details}
        renderSource={renderSource}
        state={{ ...baseState, source: null }}
      />,
    );
    rerender(
      <OntologyStudio
        dataset={{ id: "demo", label: "Atelier", revision: "1", graph }}
        embedded
        locale="en"
        details={details}
        renderSource={renderSource}
        state={{ ...baseState, source: { owner: "a", id: "a#2", scope: "entity" } }}
      />,
    );
    await vi.waitFor(() => expect(scrollIntoView).toHaveBeenCalledTimes(2));
  });

  it("M1: a fresh studio instance scrolls the same passage again (key is per-instance)", async () => {
    const scrollIntoView = vi.fn();
    (Element.prototype as any).scrollIntoView = scrollIntoView;
    const renderSource = (element: HTMLElement, ctx: any) => {
      element.textContent = `source:${ctx.state.source.id}`;
      return () => {};
    };
    const studio = (
      <OntologyStudio
        dataset={{ id: "demo", label: "Atelier", revision: "1", graph }}
        embedded
        locale="en"
        details={details}
        renderSource={renderSource}
        state={{
          focusId: "a",
          selection: { types: [], communities: [], entities: ["a", "b"] },
          source: { owner: "a", id: "a#1", scope: "entity" },
        }}
      />
    );
    const first = render(studio);
    await vi.waitFor(() => expect(scrollIntoView).toHaveBeenCalledTimes(1));
    // Unmount while the viewer is still open: no close ever resets the key.
    first.unmount();
    render(studio);
    await vi.waitFor(() => expect(scrollIntoView).toHaveBeenCalledTimes(2));
  });
});
