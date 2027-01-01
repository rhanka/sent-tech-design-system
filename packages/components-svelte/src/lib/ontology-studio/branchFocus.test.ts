import { cleanup, fireEvent, render } from "@testing-library/svelte";
import { tick } from "svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import OntologyStudio from "./OntologyStudio.svelte";

vi.mock("@sentropic/graph/studio/canvas", () => ({
  attachPart: () => () => {},
}));

const taxonomy = {
  schema: "engram_ontology_class_hierarchies_v1",
  hierarchies: {
    main: {
      root_class_ids: ["class:Root"],
      classes_by_id: {
        "class:Root": {
          id: "class:Root", label: "Root", parent_id: null,
          child_ids: ["class:SubA"], level: 0, member_node_types: ["TypeRoot"],
        },
        "class:SubA": {
          id: "class:SubA", label: "SubA", parent_id: "class:Root", child_ids: [],
          level: 1, member_node_types: ["Widget"],
        },
      },
    },
  },
};

const dataset = () => ({
  id: "demo",
  label: "Atelier",
  revision: "1",
  taxonomy,
  graph: {
    nodes: [
      { id: "r", label: "RootOne", type: "TypeRoot", community_name: "C1", x: 0, y: 0 },
      { id: "a", label: "Alpha", type: "Widget", community_name: "C1", x: 60, y: 20 },
    ],
    links: [{ source: "r", target: "a", relation: "expose" }],
  },
});

const buttonByText = (root: HTMLElement, text: string) =>
  [...root.querySelectorAll("button")].find((b) => b.textContent?.trim() === text);

describe("nested branch focus reveal (B7)", () => {
  afterEach(() => cleanup());

  it("focusing a nested branch button opens its menu, not an ancestor branch's", async () => {
    const { container } = render(OntologyStudio, {
      props: { dataset: dataset(), embedded: true },
    });
    // Expand Root, then SubA, so the Widget leaf branch is nested twice.
    const rootBranch = buttonByText(container, "Root")!.closest(".st-studio__branch") as HTMLElement;
    expect(rootBranch).toBeTruthy();
    await fireEvent.click(buttonByText(rootBranch, "+")!);
    await tick();

    const subBranch = buttonByText(rootBranch, "SubA")!.closest(".st-studio__branch") as HTMLElement;
    expect(subBranch).toBeTruthy();
    expect(subBranch).not.toBe(rootBranch);
    await fireEvent.click(buttonByText(subBranch, "+")!);
    await tick();

    const leafBranch = buttonByText(subBranch, "Widget")!.closest(".st-studio__branch") as HTMLElement;
    expect(leafBranch).toBeTruthy();
    expect(leafBranch).not.toBe(subBranch);
    expect(buttonByText(leafBranch, "Grouped")).toBeFalsy();

    const stateButton = [...leafBranch.querySelectorAll("button")].find(
      (b) => b.getAttribute("title") === "Widget · Normal",
    )!;
    stateButton.dispatchEvent(new FocusEvent("focusin", { bubbles: true }));
    await tick();

    // The nested branch's own menu opened inside it; ancestor branches
    // (SubA, Root) must not steal the reveal via bubbled focusin.
    expect(buttonByText(leafBranch, "Grouped")).toBeTruthy();
  });
});
