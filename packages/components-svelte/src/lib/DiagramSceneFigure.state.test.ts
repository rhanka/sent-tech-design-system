import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render } from "@testing-library/svelte";
import { tick } from "svelte";
// The design system reaches the semantic model through its build output: the
// layering guard keeps the package specifier out of design system sources.
import {
  createDocument,
  DIAGRAM_PRESENTATION_V2_CONTRACT_PIN,
  documentRef,
  entityRef,
  enumeration,
  m3ProfileRegistry,
  relationRef,
  shippedExecutorBindings,
  text,
} from "../../../diagram-core/dist/index.js";
import { cardLineMeasurer } from "../../../diagram-canvas/dist/presentation/diagramCardModel.js";
import DiagramSceneFigure, { type DiagramSceneFigureProps } from "./DiagramSceneFigure.svelte";

beforeEach(() => {
  vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
  vi.stubGlobal("MutationObserver", class { observe() {} disconnect() {} takeRecords() { return []; } });
  vi.stubGlobal("matchMedia", () => ({ matches: true, addEventListener() {}, removeEventListener() {} }));
  Object.defineProperty(HTMLElement.prototype, "clientWidth", { configurable: true, get: () => 1280 });
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  delete (HTMLElement.prototype as { clientWidth?: number }).clientWidth;
});

const measurement = cardLineMeasurer();

/** A four-state release machine: initial, two pills, final, plus a guarded retry. */
function stateScene() {
  let document = createDocument({ documentId: documentRef("figure-state"), profileRefs: ["state@1"] });
  const states = [
    ["s0", "Draft", "initial"],
    ["s1", "In review", "normal"],
    ["s2", "Approved", "normal"],
    ["s3", "Closed", "final"],
  ] as const;
  for (const [id, name, kind] of states) {
    document = {
      ...document,
      entities: {
        ...document.entities,
        [entityRef(id)]: { id: entityRef(id), profile: "state@1", type: "state", attributes: { name: text(name), kind: enumeration(kind) } },
      },
    };
  }
  const edges: readonly (readonly [string, string, string, Record<string, ReturnType<typeof text> | ReturnType<typeof enumeration>>])[] = [
    ["a", "s0", "s1", { event: text("submit") }],
    ["b", "s1", "s2", { event: text("approve"), guard: text("checks pass") }],
    ["c", "s2", "s3", { event: text("close") }],
    ["r", "s1", "s0", { event: text("request changes"), kind: enumeration("retry") }],
  ];
  for (const [id, from, to, attributes] of edges) {
    document = {
      ...document,
      relations: {
        ...document.relations,
        [relationRef(id)]: {
          id: relationRef(id),
          profile: "state@1",
          type: "transition",
          endpoints: [{ role: "source", target: entityRef(from) }, { role: "target", target: entityRef(to) }],
          attributes,
        },
      },
    };
  }
  return document;
}

function propsFor(): DiagramSceneFigureProps {
  return {
    document: stateScene(),
    registry: m3ProfileRegistry,
    bindings: shippedExecutorBindings,
    presentation: { contractPin: DIAGRAM_PRESENTATION_V2_CONTRACT_PIN, entities: {}, legends: {}, categoryTokens: [] },
    measureLines: measurement,
  };
}

describe("DiagramSceneFigure — state@1 live host", () => {
  it("renders a lifecycle machine as state boxes, not as generic cards", async () => {
    const view = render(DiagramSceneFigure, propsFor());
    await tick();
    const variants = [...view.container.querySelectorAll("[data-state-variant]")].map((node) => node.getAttribute("data-state-variant"));
    expect(variants).toContain("initial");
    expect(variants).toContain("final");
    expect(variants).toContain("normal");
    expect(view.container.querySelector(".st-diagramState-svg")).not.toBeNull();
  });

  it("names the initial and final states for assistive technology", async () => {
    const view = render(DiagramSceneFigure, propsFor());
    await tick();
    const titles = [...view.container.querySelectorAll(".st-diagramStatePseudo title")].map((node) => node.textContent);
    expect(titles).toEqual(["Draft", "Closed"]);
  });

  it("exposes the guarded retry in the transition table fallback", async () => {
    const view = render(DiagramSceneFigure, propsFor());
    await tick();
    const table = view.container.querySelector(".st-diagramState-fallback");
    expect(table?.textContent).toContain("request changes");
    expect(table?.textContent).toContain("In review");
    expect(table?.textContent).toContain("checks pass");
  });
});
