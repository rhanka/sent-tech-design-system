import { describe, expect, it, vi } from "vitest";
import { tooltipLines } from "../../src/studio/canvas/mount.js";
import { settings } from "../../src/studio/settings.js";

function fakeCanvas(over: Record<string, unknown> = {}) {
  return {
    layoutMode: "force",
    forceSpread: 1.2,
    forceLinks: 0.6,
    edgeOpacity: 0.5,
    edgeOpacityOverride: null,
    colorMode: "folder",
    curvedLinks: true,
    edgeAlphaMode: "dense",
    updateDisplayStyle: vi.fn(),
    resolveForceLayout: vi.fn(),
    resetForceLayout: vi.fn(),
    selectLayoutMode: vi.fn(),
    animateFitAndRender: vi.fn(),
    ...over,
  };
}

function flatten(widget: any, out: any[] = []): any[] {
  if (!widget || typeof widget !== "object") return out;
  out.push(widget);
  for (const child of widget.children ?? []) flatten(child, out);
  return out;
}

function popover(canvas: any, locale = "en") {
  const ui = { canvas, settings: true, refresh: vi.fn() };
  const root = settings({ locale, labels: undefined } as any, ui as any);
  return { ui, widgets: flatten(root) };
}

const byLabel = (widgets: any[], label: string) =>
  widgets.find((w) => w.label === label);

describe("graph settings sliders", () => {
  it("uses Engram ranges for spread, links and opacity", () => {
    const { widgets } = popover(fakeCanvas());
    expect(byLabel(widgets, "Spread")).toMatchObject({ min: 0.2, max: 3, step: 0.1 });
    expect(byLabel(widgets, "Links")).toMatchObject({ min: 0.2, max: 2, step: 0.1 });
    expect(byLabel(widgets, "Opacity")).toMatchObject({ min: 0.02, max: 1, step: 0.02 });
  });

  it("updates spread/links on input without solving, solves once warm on commit", () => {
    const canvas = fakeCanvas();
    const { widgets } = popover(canvas);
    const spread = byLabel(widgets, "Spread");
    spread.run(1.8);
    spread.run(2.4);
    expect(canvas.forceSpread).toBe(2.4);
    expect(canvas.resolveForceLayout).not.toHaveBeenCalled();
    spread.commit(2.4);
    expect(canvas.resolveForceLayout).toHaveBeenCalledTimes(1);
    expect(canvas.resolveForceLayout).toHaveBeenCalledWith({ warmStart: true });

    const links = byLabel(widgets, "Links");
    links.run(1.1);
    expect(canvas.forceLinks).toBe(1.1);
    expect(canvas.resolveForceLayout).toHaveBeenCalledTimes(1);
    links.commit(1.1);
    expect(canvas.resolveForceLayout).toHaveBeenCalledTimes(2);
  });

  it("disables force sliders and reset outside force, enables them on force", () => {
    const off = popover(fakeCanvas({ layoutMode: "radial" })).widgets;
    expect(byLabel(off, "Spread").disabled).toBe(true);
    expect(byLabel(off, "Links").disabled).toBe(true);
    expect(byLabel(off, "Reset layout").disabled).toBe(true);
    expect(byLabel(off, "Opacity").disabled).toBeFalsy();

    const on = popover(fakeCanvas({ layoutMode: "force" })).widgets;
    expect(byLabel(on, "Spread").disabled).toBeFalsy();
    expect(byLabel(on, "Links").disabled).toBeFalsy();
    expect(byLabel(on, "Reset layout").disabled).toBeFalsy();
  });

  it("reset calls the cold reset on the canvas context", () => {
    const canvas = fakeCanvas();
    const { widgets } = popover(canvas);
    byLabel(widgets, "Reset layout").run();
    expect(canvas.resetForceLayout).toHaveBeenCalledTimes(1);
  });

  it("keeps opacity live: updates style on input and never solves", () => {
    const canvas = fakeCanvas();
    const { widgets } = popover(canvas);
    byLabel(widgets, "Opacity").run(0.75);
    expect(canvas.edgeOpacityOverride).toBe(0.75);
    expect(canvas.updateDisplayStyle).toHaveBeenCalled();
    expect(canvas.resolveForceLayout).not.toHaveBeenCalled();
  });

  it("localizes the force controls in French", () => {
    const { widgets } = popover(fakeCanvas(), "fr");
    expect(byLabel(widgets, "Écart")).toBeTruthy();
    expect(byLabel(widgets, "Liens")).toBeTruthy();
    expect(byLabel(widgets, "Opacité")).toBeTruthy();
    expect(byLabel(widgets, "Réinitialiser")).toBeTruthy();
  });
});

describe("tooltipLines", () => {
  const en = (a: string, b = a) => a;
  const fr = (a: string, b = a) => b;

  it("shows node label, type and degree together", () => {
    expect(tooltipLines({ node: { label: "Alpha", type: "Point", degree: 1 } }, en))
      .toEqual(["Alpha", "Point", "Degree: 1"]);
    expect(tooltipLines({ node: { id: "a", node_type: "Point", degree: 1 } }, fr))
      .toEqual(["a", "Point", "Degré: 1"]);
  });

  it("shows edge source, relation and target", () => {
    expect(tooltipLines(
      { edge: { sourceLabel: "Alpha", edge: { relation: "expose" }, targetLabel: "Beta" } }, en))
      .toEqual(["Alpha", "expose", "Beta"]);
    expect(tooltipLines(
      { edge: { sourceLabel: "Alpha", edge: {}, targetLabel: "Beta" } }, en))
      .toEqual(["Alpha", "edge", "Beta"]);
    expect(tooltipLines(
      { edge: { sourceLabel: "Alpha", edge: {}, targetLabel: "Beta" } }, fr))
      .toEqual(["Alpha", "lien", "Beta"]);
  });

  it("keeps hostile labels as plain text lines", () => {
    const hostile = "<img src=x onerror=alert(1)>";
    const lines = tooltipLines({ node: { label: hostile, type: "Point", degree: 0 } }, en);
    expect(lines[0]).toBe(hostile);
  });
});
