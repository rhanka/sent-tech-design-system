import { fireEvent, render } from "@testing-library/svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import OntologyStudio from "./OntologyStudio.svelte";

// No canvas in jsdom: canvas hosts are inert, slots delegate like the real
// attachPart (mount.js) does.
vi.mock("@sentropic/graph/studio/canvas", () => ({
  attachPart: (element: HTMLElement, kind: string, view: any, props: any) => {
    if (kind === "canvas") return () => {};
    const renderSlot = kind === "source" ? props.renderSource : props.renderCitations;
    return renderSlot?.(element, view.controller.model);
  },
}));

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
    description: "Alpha.", citationCount: 3,
    references: [
      { file: "docs/z.md", section: "Intro", quote: "same quote", page: 2 },
      { file: "docs/a.md", section: "Body", quote: "same quote", page: 1 },
      { file: "docs/z.md", quote: "unique" },
    ],
  },
  b: {
    description: "Beta.",
    references: [{ file: "docs/b.md", section: "Bee", quote: "bee quote", page: 4 }],
  },
};

function setup(locale: "en" | "fr" = "en", citationsSlot = false) {
  const scrollIntoView = vi.fn();
  (Element.prototype as any).scrollIntoView = scrollIntoView;
  const sourceCleanups: string[] = [];
  const citationCleanups: string[] = [];
  const renderSource = vi.fn((element: HTMLElement, ctx: any) => {
    element.textContent = `source:${ctx.state.source.id}@${ctx.state.source.owner}:${ctx.state.source.scope}`;
    return () => { sourceCleanups.push(String(ctx.state.source.id)); };
  });
  const renderCitations = vi.fn((element: HTMLElement, ctx: any) => {
    element.textContent = `citations:${ctx.state.focusId}`;
    return () => { citationCleanups.push(String(ctx.state.focusId)); };
  });
  const props: any = {
    dataset: { id: "demo", label: "Atelier", revision: "1", graph },
    embedded: true,
    locale,
    details,
    renderSource,
    ...(citationsSlot ? { renderCitations } : {}),
    state: { focusId: "a", selection: { types: [], communities: [], entities: ["a", "b"] } },
  };
  const rendered = render(OntologyStudio, { props });
  return { ...rendered, props, scrollIntoView, sourceCleanups, citationCleanups, renderSource, renderCitations };
}

const buttonByText = (container: HTMLElement, prefix: string) =>
  [...container.querySelectorAll("button")].find((b) => b.textContent?.trim().startsWith(prefix));

afterEach(() => {
  delete (Element.prototype as any).scrollIntoView;
});

describe("citation focus (Svelte)", () => {
  it("mounts the citations slot for the focused owner and cleans it up on owner switch", async () => {
    const s = setup("en", true);
    expect(s.container.textContent).toContain("citations:a");
    expect(s.container.textContent).toContain("Alpha");

    await s.rerender({
      props: {
        ...s.props,
        state: { focusId: "b", selection: { types: [], communities: [], entities: ["a", "b"] } },
      },
    });
    expect(s.citationCleanups).toEqual(["a"]);
    expect(s.container.textContent).toContain("citations:b");
    expect(s.container.textContent).toContain("Beta");
  });

  it("opens Voir la source, marks the passage once, scrolls once and cleans up on close", async () => {
    const s = setup("fr");
    // Expand the docs/a.md file group, then open its passage.
    await fireEvent.click(buttonByText(s.container, "docs/a.md")!);
    const open = buttonByText(s.container, "Voir la source");
    expect(open).toBeTruthy();
    await fireEvent.click(open!);

    expect(s.container.textContent).toContain("source:a#2@a:entity");
    const current = s.container.querySelector("[data-cite-current='true']");
    expect(current?.getAttribute("data-cite-key")).toBe("a#a#2");
    expect(current?.textContent).toContain("same quote");
    // The other "same quote" passage (docs/z.md) is not marked.
    expect(s.container.querySelectorAll("[data-cite-current='true']")).toHaveLength(1);

    await vi.waitFor(() => expect(s.scrollIntoView).toHaveBeenCalledTimes(1));
    expect(s.scrollIntoView).toHaveBeenCalledWith({ block: "nearest" });

    // A host round-trip re-render with the same source does not scroll again.
    await s.rerender({
      props: {
        ...s.props,
        state: {
          focusId: "a", selection: { types: [], communities: [], entities: ["a", "b"] },
          source: { owner: "a", id: "a#2", scope: "entity" },
        },
      },
    });
    expect(s.scrollIntoView).toHaveBeenCalledTimes(1);

    // Closing the viewer (host sends source null back) unmounts the slot.
    await s.rerender({
      props: {
        ...s.props,
        state: { focusId: "a", selection: { types: [], communities: [], entities: ["a", "b"] }, source: null },
      },
    });
    expect(s.sourceCleanups).toEqual(["a#2"]);
    expect(s.container.querySelector("[data-cite-current='true']")).toBeNull();
    expect(s.container.textContent).not.toContain("source:a#2");
  });

  it("scrolls again when the same passage is reopened after the viewer closed", async () => {
    const s = setup("fr");
    await fireEvent.click(buttonByText(s.container, "docs/a.md")!);
    await fireEvent.click(buttonByText(s.container, "Voir la source")!);
    await vi.waitFor(() => expect(s.scrollIntoView).toHaveBeenCalledTimes(1));

    const base = { focusId: "a", selection: { types: [], communities: [], entities: ["a", "b"] } };
    await s.rerender({ props: { ...s.props, state: { ...base, source: null } } });
    await s.rerender({
      props: { ...s.props, state: { ...base, source: { owner: "a", id: "a#2", scope: "entity" } } },
    });
    await vi.waitFor(() => expect(s.scrollIntoView).toHaveBeenCalledTimes(2));
  });

  it("follows a second cited owner: detail switches, its file opens and the passage scrolls", async () => {
    const s = setup();
    await vi.waitFor(() => expect(s.container.textContent).toContain("Alpha"));

    // Host navigation inside the open thread returns owner b as the state.
    await s.rerender({
      props: {
        ...s.props,
        state: {
          focusId: "b", selection: { types: [], communities: [], entities: ["a", "b"] },
          source: { owner: "b", id: "b#1", scope: "selection" },
        },
      },
    });

    expect(s.container.textContent).toContain("source:b#1@b:selection");
    expect(s.container.textContent).toContain("Beta");
    const current = s.container.querySelector("[data-cite-current='true']");
    expect(current?.getAttribute("data-cite-key")).toBe("b#b#1");
    expect(current?.textContent).toContain("bee quote");
    await vi.waitFor(() => expect(s.scrollIntoView).toHaveBeenCalled());
    expect(s.scrollIntoView.mock.calls.some(([arg]) => arg?.block === "nearest")).toBe(true);
  });
});
