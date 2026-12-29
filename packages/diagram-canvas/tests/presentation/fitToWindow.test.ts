/**
 * DE-2 step 8 (OWNER-ADDENDA ask 9): fit-to-window framing for figure/comparison
 * hosts (`max-height: calc(100vh - 24px)`, `max-width: 100%`, centred) while
 * keeping the component default (`0.85 × windowH`, Z-3 / AC-23) untouched.
 */
import { readFileSync } from "node:fs";
import { CURRENT_SCHEMA_VERSION, DIAGRAM_PRESENTATION_V2_CONTRACT_PIN, m3ProfileRegistry, shippedExecutorBindings, type SemanticDocument } from "@sentropic/diagram-core";
import { describe, expect, it } from "vitest";

import {
  cameraFit,
  DEFAULT_MAX_DISPLAY_SCALE,
  FIT_ASPECT,
  FIT_WINDOW_HEIGHT_SHARE,
  FIT_WINDOW_MARGIN_PX,
  fitBox,
} from "../../src/camera.js";
import { cardLineMeasurer, defaultCardMeasure, sceneCardMeasure } from "../../src/presentation/diagramCardModel.js";
import { sceneFit, scenePlacement, sceneViewportFit, type ScenePresentation } from "../../src/presentation/diagramSceneModel.js";
import { renderSceneSvg } from "../../src/presentation/renderSceneSvg.js";
import { r7ConnectorsFixture } from "../../test-support/r7ConnectorsFixture.js";

describe("fit-to-window host framing (DE-2 ask 9)", () => {
  it("preserves the Z-3 / AC-23 default fit box (0.85 × windowH capped at 16:9) when fitToWindow is omitted or false", () => {
    expect(FIT_WINDOW_MARGIN_PX).toBe(24);
    expect(fitBox(1440, 900)).toEqual({ width: 1440, height: Math.min(1440 / FIT_ASPECT, FIT_WINDOW_HEIGHT_SHARE * 900) });
    expect(fitBox(1440, 900, false)).toEqual(fitBox(1440, 900));
    expect(fitBox(1600, 500)).toEqual({ width: 1600, height: 0.85 * 500 });
  });

  it("preserves the outer phone frame height when a panning drawing has a page legend", () => {
    const input = { bounds: { x: 0, y: 0, width: 1770, height: 5880 },
      viewWidth: 390, windowHeight: 844, architecture: true, narrowFrame: true };
    const ordinary = sceneViewportFit(input, 375, 15, false);
    const withLegend = sceneViewportFit(input, 375, 15, true);
    expect(withLegend.height).toBe(sceneFit(input).fitHeight);
    expect(ordinary.height).toBeLessThan(withLegend.height);
    expect(withLegend.fit).toMatchObject({ fitWidth: 375, fitHeight: withLegend.height - 15, zoom: 0.45, pans: true });
  });

  it("frames against calc(100vh - 24px) × 100% and centres the drawing when fitToWindow is true", () => {
    expect(fitBox(1440, 900, true)).toEqual({ width: 1440, height: 876 });
    expect(fitBox(1600, 500, true)).toEqual({ width: 1600, height: 476 });
    // SSR / unmeasured window height falls back to 16:9 without returning Infinity.
    expect(fitBox(1280, Number.POSITIVE_INFINITY, true)).toEqual({ width: 1280, height: 1280 / FIT_ASPECT });

    const bounds = { x: 0, y: 0, width: 1800, height: 1500 };
    const defaultFit = sceneFit({ bounds, viewWidth: 1440, windowHeight: 900 });
    const windowFit = sceneFit({ bounds, viewWidth: 1440, windowHeight: 900, fitToWindow: true });
    // fitToWindow gains the full window height minus 24 px (876 vs 765), yielding a larger fit zoom.
    expect(windowFit.zoom).toBeGreaterThan(defaultFit.zoom);
    expect(windowFit.fitHeight).toBeLessThanOrEqual(900 - FIT_WINDOW_MARGIN_PX);
    expect(windowFit.zoom).toBeLessThanOrEqual(DEFAULT_MAX_DISPLAY_SCALE);
    expect(windowFit.pans).toBe(false);

    const placed = scenePlacement(bounds, windowFit.zoom, windowFit);
    expect(placed.overflowX).toBe(false);
    expect(placed.overflowY).toBe(false);
    expect(placed.translateX).toBeCloseTo((1440 - bounds.width * windowFit.zoom) / 2, 6);
    expect(placed.translateY).toBeCloseTo((windowFit.fitHeight - bounds.height * windowFit.zoom) / 2, 6);

    // Horizontal scrollbar thickness stays inside windowHeight - 24 so CSS max-height never clips.
    const withBar = cameraFit({ bounds, viewWidth: 1440, windowHeight: 900, scrollbarHeight: 16, fitToWindow: true });
    expect(withBar.fitHeight + 16).toBeLessThanOrEqual(900 - FIT_WINDOW_MARGIN_PX);

    const phone = { bounds, viewWidth: 390, windowHeight: 844 };
    const legacyPhone = sceneFit(phone);
    expect(legacyPhone.zoom).toBe(0.30);
    expect(legacyPhone.pans).toBe(true);
    const overview = sceneFit({ ...phone, fitToWindow: true });
    expect(overview.zoom).toBeLessThan(0.30);
    expect(overview.pans).toBe(false);
    expect(scenePlacement(bounds, overview.zoom, overview)).toMatchObject({ overflowX: false, overflowY: false });
  });

  it("keeps default 0.85x framing on existing first-paint scenes while enabling fitToWindow on r7 comparison scenes", () => {
    const html = readFileSync(new URL("../../../../tools/diagram-first-paint/index.html", import.meta.url), "utf8");
    const main = readFileSync(new URL("../../../../tools/diagram-first-paint/main.js", import.meta.url), "utf8");
    const browser = readFileSync(new URL("../../../../tools/diagram-first-paint/browser.mjs", import.meta.url), "utf8");
    expect(html).not.toContain("max-height: calc(100vh - 24px)");
    expect(main).toContain("fitToWindow");
    expect(main).toContain("r7-");
    // REQ-R7-18 / REQ-R7-30: unfold refit check must execute BEFORE any Ajuster click.
    const unfoldCheckIdx = browser.indexOf("check(unfolded, scene, viewport.width);");
    const unfoldParityIdx = browser.indexOf("equalGeometry(parityGeometry(unfolded), current");
    const refitClickIdx = browser.indexOf("await refit.click();");
    expect(unfoldCheckIdx).toBeGreaterThan(-1);
    expect(unfoldParityIdx).toBeGreaterThan(unfoldCheckIdx);
    expect(refitClickIdx).toBeGreaterThan(unfoldParityIdx);
  });

  it("forwards fitToWindow to sceneFit in renderSceneSvg", () => {
    const ids = Array.from({ length: 12 }, (_, i) => `n${i}`);
    const document = {
      documentId: "document:svg-fit-to-window",
      schemaVersion: CURRENT_SCHEMA_VERSION,
      revision: 1,
      profileRefs: ["generic@2"],
      typeDefinitions: {},
      entities: Object.fromEntries(ids.map((id) => [`entity:${id}`, { id: `entity:${id}`, profile: "generic@2", type: "node", attributes: { name: { kind: "text", value: id } } }])),
      relations: {},
      ports: {},
      resources: {},
      extensions: [],
    } as unknown as SemanticDocument;
    const presentation = {
      contractPin: { ...DIAGRAM_PRESENTATION_V2_CONTRACT_PIN },
      entities: Object.fromEntries(ids.map((id) => [`occurrence:e.${id}`, { form: "card", anatomy: "v2", text: { title: id, body: "Card" } }])),
      legends: {},
      categoryTokens: [],
    } as unknown as ScenePresentation;
    const input = {
      document,
      presentation,
      registry: m3ProfileRegistry,
      bindings: shippedExecutorBindings,
      measureLines: cardLineMeasurer(sceneCardMeasure(defaultCardMeasure)),
      collapsed: [] as never[],
      targetWidth: 1440,
    };
    const normal = renderSceneSvg(input);
    const windowed = renderSceneSvg(input, { fitToWindow: true });
    const scaleOf = (svg: string) => Number(svg.match(/data-display-scale="([^"]+)"/)?.[1]);
    expect(scaleOf(windowed.svg)).toBeGreaterThanOrEqual(scaleOf(normal.svg));
    const expectedWindowFit = sceneFit({ bounds: windowed.scene.bounds!, viewWidth: 1440, windowHeight: 900, fitToWindow: true });
    expect(scaleOf(windowed.svg)).toBeCloseTo(expectedWindowFit.zoom, 6);
  });

  it("fits r7-connectors at 390 × 844 with token-width strokes and readable edge labels (REQ-R7-11 / REQ-R7-18)", () => {
    const { document, presentation } = r7ConnectorsFixture();
    const { svg, scene } = renderSceneSvg({
      document, presentation, registry: m3ProfileRegistry, bindings: shippedExecutorBindings,
      measureLines: cardLineMeasurer(sceneCardMeasure(defaultCardMeasure)), collapsed: [], targetWidth: 390,
    }, { fitToWindow: true, windowHeight: 844 });
    const fit = sceneFit({ bounds: scene.bounds!, viewWidth: 390, windowHeight: 844, portrait: true, architecture: true, fitToWindow: true });
    const zoom = Number(svg.match(/data-display-scale="([^"]+)"/)?.[1]);
    expect(zoom).toBeCloseTo(fit.zoom);
    expect(zoom).toBe(0.45);
    expect(fit.pans).toBe(true);
    const expectedWidths: readonly [string, number][] = [
      ["occurrence:r.r-solid", 3.5],
      ["occurrence:r.r-emph", 5],
      ["occurrence:r.r-dashed", 3.5],
      ["occurrence:r.r-dotted", 3.5],
    ];
    for (const [occurrence, expectedWidth] of expectedWidths) {
      const shaft = svg.match(new RegExp(`<path data-scene-edge="${occurrence}"[^>]+>`))?.[0];
      const label = svg.match(new RegExp(`<g data-scene-label="${occurrence}"[^>]+>`))?.[0];
      expect.soft(Number(shaft?.match(/stroke-width="([^"]+)"/)?.[1]), occurrence).toBe(expectedWidth);
      expect.soft(Number(label?.match(/font-size="([^"]+)"/)?.[1]) * zoom, occurrence).toBeGreaterThanOrEqual(8);
    }
    const expectedSwatchWidths: readonly [string, number][] = [
      ["solid:arrow:default", 3.5],
      ["solid:none:emphasis", 5],
      ["dashed:arrow:default", 3.5],
      ["dotted:arrow:default", 3.5],
    ];
    for (const [styleKey, expectedWidth] of expectedSwatchWidths) {
      const swatch = svg.match(new RegExp(`<path data-legend-swatch="${styleKey}"[^>]+>`))?.[0];
      expect.soft(Number(swatch?.match(/stroke-width="([^"]+)"/)?.[1]), styleKey).toBe(expectedWidth);
    }
  });
});
