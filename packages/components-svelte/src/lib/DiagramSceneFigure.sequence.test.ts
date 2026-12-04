import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render } from "@testing-library/svelte";
import { tick } from "svelte";
import { DIAGRAM_PRESENTATION_V2_CONTRACT_PIN, m3ProfileRegistry, shippedExecutorBindings } from "../../../diagram-canvas/tests/scene-host-fixtures.js";
import DiagramSceneFigure, { type DiagramSceneFigureProps } from "./DiagramSceneFigure.svelte";

beforeEach(() => {
  vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
  vi.stubGlobal("MutationObserver", class { observe() {} disconnect() {} takeRecords() { return []; } });
  vi.stubGlobal("matchMedia", () => ({ matches: true, addEventListener() {}, removeEventListener() {} }));
  Object.defineProperty(HTMLElement.prototype, "clientWidth", { configurable: true, get: () => 1280 });
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); delete (HTMLElement.prototype as { clientWidth?: number }).clientWidth; });

const PROFILE = "sequence@1";
const participant = (id: string, name: string, order: number) => ({
  id: `entity:${id}`, profile: PROFILE, type: "participant",
  attributes: { name: { kind: "text", value: name }, order: { kind: "quantity", value: order, unit: "index" } },
});
const message = (from: string, to: string, label: string, step: number, kind: string) => ({
  id: `relation:${from}.${to}`, profile: PROFILE, type: "message",
  endpoints: [{ role: "from", target: `entity:${from}` }, { role: "to", target: `entity:${to}` }],
  attributes: { label: { kind: "text", value: label }, kind: { kind: "enum", value: kind }, step: { kind: "quantity", value: step, unit: "index" } },
});

function sequenceProps(): DiagramSceneFigureProps {
  const document = {
    documentId: "document:seq-host", schemaVersion: { major: 1, minor: 1 }, revision: 0,
    profileRefs: [PROFILE], typeDefinitions: {}, ports: {}, resources: {}, extensions: [],
    entities: {
      "entity:client": participant("client", "Client", 0),
      "entity:gateway": participant("gateway", "Gateway", 1),
    },
    relations: {
      "relation:client.gateway": message("client", "gateway", "POST /checkout", 0, "sync"),
      "relation:gateway.client": message("gateway", "client", "202 Accepted", 1, "return"),
    },
  };
  return {
    document, registry: m3ProfileRegistry, bindings: shippedExecutorBindings,
    presentation: { contractPin: DIAGRAM_PRESENTATION_V2_CONTRACT_PIN, entities: {}, legends: {}, categoryTokens: [] },
  } as unknown as DiagramSceneFigureProps;
}

describe("DiagramSceneFigure sequence@1 host — Svelte", () => {
  it("should paint the time-space matrix instead of component cards", async () => {
    const view = render(DiagramSceneFigure, sequenceProps());
    await tick();
    const scene = view.container.querySelector("[data-sequence-scene]");
    expect(scene).not.toBeNull();
    expect(scene!.querySelectorAll("[data-sequence-lifeline]").length).toBe(2);
    expect(scene!.querySelectorAll("[data-sequence-message]").length).toBe(2);
    expect(view.container.querySelector(".st-diagramCard")).toBeNull();
  });

  it("should give the sequence layer and its SVG the drawing size, never a percentage of an unsized parent", async () => {
    // P1 regression: the layer was `position:absolute; inset:0` inside the
    // absolute, auto-sized world, and the SVG was 100% of it: a 0 × 0 surface.
    // Chrome confirms the used size in tests/browser/sequence-host.browser.test.mjs.
    const view = render(DiagramSceneFigure, sequenceProps());
    await tick();
    const container = view.container;
    const layer = container.querySelector<HTMLElement>("[data-sequence-scene]")!;
    const svg = layer.querySelector("svg.st-diagramSequence")!;
    const [, , viewWidth, viewHeight] = svg.getAttribute("viewBox")!.split(" ").map(Number);
    expect(viewWidth).toBeGreaterThan(0);
    expect(viewHeight).toBeGreaterThan(0);
    expect(layer.style.width).toBe(`${viewWidth}px`);
    expect(layer.style.height).toBe(`${viewHeight}px`);
    expect(layer.style.inset).toBe("");
    expect(Number(svg.getAttribute("width"))).toBe(Math.ceil(viewWidth!));
    expect(Number(svg.getAttribute("height"))).toBe(Math.ceil(viewHeight!));
    // Two lifelines one column apart: the drawing is at least two headers wide.
    expect(viewWidth).toBeGreaterThanOrEqual(2 * 168);
  });

  it("should keep the chronological table fallback reachable", async () => {
    const view = render(DiagramSceneFigure, sequenceProps());
    await tick();
    const fallback = view.container.querySelector(".st-diagramSequence-fallback");
    expect(fallback).not.toBeNull();
    expect(fallback!.textContent).toContain("POST /checkout");
    expect(fallback!.textContent).toContain("202 Accepted");
  });
});
