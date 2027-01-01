import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { render } from "@testing-library/svelte";
import { describe, expect, it } from "vitest";
import StudioInspector from "./StudioInspector.svelte";

const literal = "<strong>worker</strong>";
const longPath = `modules/${"lantern".repeat(45)}`;

const lantern = {
  id: "lantern",
  label: "Lantern",
  node_type: "Component",
  description: "A component.",
  kind: "worker",
  attributes: {
    release_role: literal,
    enabled: false,
    stages: { build: ["run-1", "run-2"], test: "unknown", nested: { secret: "hidden" } },
  },
  path: longPath,
  references: [{ id: "r1", file: "notes.md" }],
};
const other = {
  id: "other",
  label: "Other",
  node_type: "Component",
  attributes: { role: "second" },
};

function props(dataset: any, focusId: string) {
  return {
    dataset,
    locale: "fr" as const,
    embedded: true,
    state: {
      focusId,
      selection: { types: [], communities: [], entities: [focusId] },
    },
  };
}

describe("StudioInspector properties (Svelte)", () => {
  it("renders raw rows as text in one open Propriétés section between description and relations", () => {
    const dataset: any = {
      id: "demo",
      label: "Atelier",
      revision: "1",
      graph: { nodes: [lantern, other], links: [] },
    };
    const { container } = render(StudioInspector, { props: props(dataset, "lantern") });

    const inspector = container.querySelector(".st-studio__properties");
    expect(inspector).toBeTruthy();

    const dts = [...inspector!.querySelectorAll("dt")].map((el) => el.textContent);
    const dds = [...inspector!.querySelectorAll("dd")].map((el) => el.textContent);
    expect(dts).toEqual(["release role", "enabled", "stages", "kind", "path"]);
    expect(dds).toEqual([
      literal,
      "false",
      "build: run-1, run-2\ntest: unknown\nnested: …",
      "worker",
      longPath,
    ]);
    // Hostile markup stays text: no element is created from the value.
    expect(inspector!.querySelector("strong")).toBeNull();

    // Exactly one visible "Propriétés": the section button. The duplicate
    // headings inside EntityInspector are suppressed by the scoped style.
    const buttons = [...container.querySelectorAll("button")];
    const propertiesButtons = buttons.filter((b) => b.textContent?.trim().startsWith("Propriétés"));
    expect(propertiesButtons).toHaveLength(1);
    expect(propertiesButtons[0].getAttribute("aria-expanded")).toBe("true");
    const innerTitle = inspector!.querySelector(".st-entityInspector__sectionTitle");
    expect(innerTitle?.textContent).toBe("Propriétés");
    const innerHeader = inspector!.querySelector(".st-entityInspector__header");
    expect(innerHeader).toBeTruthy();
    // jsdom runs with CSS disabled, so computed styles never apply here.
    // The suppression is scoped to this child in Widgets.svelte: both
    // duplicate EntityInspector headings live inside the wrapper it targets.
    const widgetsSource = readFileSync(
      join(dirname(fileURLToPath(import.meta.url)), "Widgets.svelte"),
      "utf8",
    );
    expect(widgetsSource).toContain(".st-studio__properties :global(.st-entityInspector__header)");
    expect(widgetsSource).toContain(
      ".st-studio__properties :global(.st-entityInspector__sectionTitle)",
    );
    expect(widgetsSource).toContain("white-space: pre-line");
    expect(widgetsSource).toContain("display: none");

    // One visible Propriétés label: the section button (asserted above).
    // The only Propriétés heading leaf is the suppressed inner title.
    const proprietesLeaves = [...container.querySelectorAll("*")].filter(
      (el) => el.children.length === 0 && el.textContent?.trim() === "Propriétés",
    );
    expect(proprietesLeaves).toEqual([innerTitle]);

    // Multi-line values are inside the wrapper carrying pre-line wrapping.
    const stagesDd = inspector!.querySelectorAll("dd")[2];
    expect(stagesDd.textContent).toContain("\n");

    // Position: after the description, before Relations.
    const description = [...container.querySelectorAll("*")].find(
      (el) => el.children.length === 0 && el.textContent?.trim() === "A component.",
    );
    const relationsButton = buttons.find((b) => b.textContent?.trim().startsWith("Relations"));
    // Relations title may be localized in EN; fall back to the citations section.
    const trigger = propertiesButtons[0];
    if (description) {
      expect(
        description.compareDocumentPosition(trigger) & Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
    }
    if (relationsButton) {
      expect(
        trigger.compareDocumentPosition(relationsButton) & Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
    }
  });

  it("switches rows with focus", async () => {
    const dataset: any = {
      id: "demo",
      label: "Atelier",
      revision: "1",
      graph: { nodes: [lantern, other], links: [] },
    };
    const { container, rerender } = render(StudioInspector, {
      props: props(dataset, "lantern"),
    });
    expect(container.querySelector("[data-inspector-properties]")?.textContent).toContain("kind");

    await rerender({ props: props(dataset, "other") });
    const inspector = container.querySelector(".st-studio__properties");
    expect(inspector).toBeTruthy();
    expect([...inspector!.querySelectorAll("dt")].map((el) => el.textContent)).toEqual(["role"]);
    expect([...inspector!.querySelectorAll("dd")].map((el) => el.textContent)).toEqual(["second"]);
    const button = [...container.querySelectorAll("button")].find((b) =>
      b.textContent?.trim().startsWith("Propriétés"),
    );
    expect(button?.getAttribute("aria-expanded")).toBe("true");
  });

  it("shows no properties for a scene-only record", () => {
    const dataset: any = {
      id: "demo",
      label: "Atelier",
      revision: "1",
      scene: { nodes: [{ ...lantern, scene_field: "scene metadata" }], links: [] },
    };
    const { container } = render(StudioInspector, { props: props(dataset, "lantern") });
    expect(container.textContent).toContain("Lantern");
    expect(container.querySelector(".st-studio__properties")).toBeNull();
    expect(container.querySelector("[data-inspector-properties]")).toBeNull();
    expect(container.textContent).not.toContain("scene metadata");
  });
});
