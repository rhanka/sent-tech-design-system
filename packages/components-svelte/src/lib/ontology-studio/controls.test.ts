import { cleanup, fireEvent, render } from "@testing-library/svelte";
import { tick } from "svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import OntologyStudio from "./OntologyStudio.svelte";

const hoisted = vi.hoisted(() => ({
  ctx: {
    layoutMode: "force",
    forceSpread: 1.2,
    forceLinks: 0.6,
    edgeOpacity: 0.5,
    edgeOpacityOverride: null as number | null,
    colorMode: "folder",
    curvedLinks: true,
    edgeAlphaMode: "dense",
    updateDisplayStyle: vi.fn(),
    resolveForceLayout: vi.fn(),
    resetForceLayout: vi.fn(),
    selectLayoutMode: vi.fn(),
    animateFitAndRender: vi.fn(),
  },
}));

vi.mock("@sentropic/graph/studio/canvas", () => ({
  attachPart: (_element: HTMLElement, kind: string, view: any) => {
    if (kind === "canvas") {
      view.ui.canvas = hoisted.ctx;
      view.ui.refresh();
    }
    return () => {};
  },
}));

const dataset = () => ({
  id: "demo",
  label: "Atelier",
  revision: "1",
  profile: {
    shapes: { Widget: "box" },
    variants: { Widget: { fill: "none", border: "bold" } },
  },
  graph: {
    nodes: [
      { id: "a", label: "Alpha", type: "Widget", x: 0, y: 0 },
      { id: "b", label: "Beta", type: "Point", x: 60, y: 20 },
    ],
    links: [{ source: "a", target: "b", relation: "expose" }],
  },
});

function resetCtx() {
  hoisted.ctx.layoutMode = "force";
  hoisted.ctx.forceSpread = 1.2;
  hoisted.ctx.forceLinks = 0.6;
  hoisted.ctx.edgeOpacityOverride = null;
  for (const fn of [
    hoisted.ctx.updateDisplayStyle,
    hoisted.ctx.resolveForceLayout,
    hoisted.ctx.resetForceLayout,
  ]) fn.mockClear();
}

const buttonByText = (container: HTMLElement, text: string) =>
  [...container.querySelectorAll("button")].find((b) => b.textContent?.trim() === text);

async function openSettings(container: HTMLElement, label = "Graph settings") {
  await fireEvent.click(buttonByText(container, label)!);
  await tick();
}

describe("graph controls", () => {
  beforeEach(resetCtx);
  afterEach(() => {
    vi.useRealTimers();
    cleanup();
  });

  it("solves force layout once on native change, not on input", async () => {
    const { container } = render(OntologyStudio, { props: { dataset: dataset(), embedded: true } });
    await openSettings(container);

    const spread = container.querySelector('input[aria-label="Spread"]') as HTMLInputElement;
    expect(spread).toBeTruthy();
    expect(spread.min).toBe("0.2");
    expect(spread.max).toBe("3");
    expect(spread.step).toBe("0.1");
    expect(spread.disabled).toBe(false);

    await fireEvent.input(spread, { target: { value: "2.4" } });
    await fireEvent.input(spread, { target: { value: "2.8" } });
    expect(hoisted.ctx.forceSpread).toBe(2.8);
    expect(hoisted.ctx.resolveForceLayout).not.toHaveBeenCalled();

    await fireEvent.change(spread, { target: { value: "2.8" } });
    expect(hoisted.ctx.resolveForceLayout).toHaveBeenCalledTimes(1);
    expect(hoisted.ctx.resolveForceLayout).toHaveBeenCalledWith({ warmStart: true });

    const links = container.querySelector('input[aria-label="Links"]') as HTMLInputElement;
    expect(links.min).toBe("0.2");
    expect(links.max).toBe("2");
    expect(links.step).toBe("0.1");
  });

  it("disables force sliders and reset outside force, opacity stays live", async () => {
    hoisted.ctx.layoutMode = "radial";
    const { container } = render(OntologyStudio, { props: { dataset: dataset(), embedded: true } });
    await openSettings(container);

    expect((container.querySelector('input[aria-label="Spread"]') as HTMLInputElement).disabled).toBe(true);
    expect((container.querySelector('input[aria-label="Links"]') as HTMLInputElement).disabled).toBe(true);
    expect((buttonByText(container, "Reset layout") as HTMLButtonElement).disabled).toBe(true);

    const opacity = container.querySelector('input[aria-label="Opacity"]') as HTMLInputElement;
    expect(opacity.min).toBe("0.02");
    expect(opacity.max).toBe("1");
    expect(opacity.step).toBe("0.02");
    expect(opacity.disabled).toBe(false);
    await fireEvent.input(opacity, { target: { value: "0.75" } });
    expect(hoisted.ctx.edgeOpacityOverride).toBe(0.75);
    expect(hoisted.ctx.updateDisplayStyle).toHaveBeenCalled();
    expect(hoisted.ctx.resolveForceLayout).not.toHaveBeenCalled();
  });

  it("reset runs the cold canvas reset", async () => {
    const { container } = render(OntologyStudio, { props: { dataset: dataset(), embedded: true } });
    await openSettings(container);
    await fireEvent.click(buttonByText(container, "Reset layout")!);
    expect(hoisted.ctx.resetForceLayout).toHaveBeenCalledTimes(1);
  });

  it("shows French slider labels when locale is fr", async () => {
    const { container } = render(OntologyStudio, {
      props: { dataset: dataset(), embedded: true, locale: "fr" },
    });
    await openSettings(container, "Réglages");
    expect(container.querySelector('input[aria-label="Écart"]')).toBeTruthy();
    expect(container.querySelector('input[aria-label="Liens"]')).toBeTruthy();
    expect(container.querySelector('input[aria-label="Opacité"]')).toBeTruthy();
  });

  it("outlines hollow/box glyphs with no fill and doubles bold stroke width", () => {
    const { container } = render(OntologyStudio, { props: { dataset: dataset(), embedded: true } });
    const glyphButton = (label: string) =>
      [...container.querySelectorAll("button")].find(
        (b) => b.textContent?.trim() === label && b.querySelector("svg path"),
      );
    const box = glyphButton("Widget")!.querySelector("svg path")!;
    expect(box.getAttribute("fill")).toBe("none");
    expect(box.getAttribute("stroke-width")).toBe("2.8");

    const solid = glyphButton("Point")!.querySelector("svg path")!;
    expect(solid.getAttribute("fill")).toBe("currentColor");
    expect(solid.getAttribute("stroke")).toBe("none");
  });

  it("reveals the entity-state menu on hover and dismisses after 180 ms on leave", async () => {
    vi.useFakeTimers();
    const onIntent = vi.fn();
    const { container } = render(OntologyStudio, {
      props: { dataset: dataset(), embedded: true, onIntent },
    });
    const leafButton = buttonByText(container, "Widget")!;
    const branch = leafButton.closest(".st-studio__branch") as HTMLElement;
    expect(branch).toBeTruthy();
    // Closed state button keeps its label/title in every adapter.
    const stateButton = [...branch.querySelectorAll("button")].find(
      (b) => b.getAttribute("title") === "Widget · Normal",
    );
    expect(stateButton?.textContent?.trim()).toBe("•••");

    branch.dispatchEvent(new Event("pointerenter"));
    await tick();
    expect(buttonByText(container, "Grouped")).toBeTruthy();

    branch.dispatchEvent(new Event("pointerleave"));
    vi.advanceTimersByTime(179);
    await tick();
    expect(buttonByText(container, "Grouped")).toBeTruthy();
    vi.advanceTimersByTime(1);
    await tick();
    expect(buttonByText(container, "Grouped")).toBeFalsy();
  });

  it("dismisses the entity-state menu on Escape and outside pointerdown, choosing does not select the row", async () => {
    const onIntent = vi.fn();
    const { container } = render(OntologyStudio, {
      props: { dataset: dataset(), embedded: true, onIntent },
    });
    const branch = buttonByText(container, "Widget")!.closest(".st-studio__branch") as HTMLElement;

    branch.dispatchEvent(new Event("pointerenter"));
    await tick();
    expect(buttonByText(container, "Grouped")).toBeTruthy();
    await fireEvent.keyDown(window, { key: "Escape" });
    await tick();
    expect(buttonByText(container, "Grouped")).toBeFalsy();

    branch.dispatchEvent(new Event("pointerenter"));
    await tick();
    expect(buttonByText(container, "Grouped")).toBeTruthy();
    await fireEvent.pointerDown(document.body);
    await tick();
    expect(buttonByText(container, "Grouped")).toBeFalsy();

    branch.dispatchEvent(new Event("pointerenter"));
    await tick();
    await fireEvent.click(buttonByText(container, "Grouped")!);
    await tick();
    const intents = onIntent.mock.calls.map(([intent]) => intent);
    expect(intents).toContainEqual({ type: "visibility", key: "type:Widget", value: "grouped" });
    expect(intents).not.toContainEqual({ type: "type", value: "Widget" });
  });
});
