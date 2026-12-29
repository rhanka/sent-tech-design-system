/**
 * Office-safe SVG export tests (`OFFICE-VECTOR-1`, lot 1), driven by the same
 * E1 projected-chain fixture the draw.io codec uses.
 */
import {
  layoutScene,
  resolveScene,
  type SceneLayoutInput,
  type SceneModel,
  type SceneOccurrenceRef,
} from "@sentropic/diagram-canvas/diagramSceneModel";
import { createHash } from "node:crypto";
import { convertEngramErdScene } from "@sentropic/diagram-core";
import { loadErdFixture } from "../../diagram-canvas/test-support/erdFixtures.js";
import { describe, expect, it } from "vitest";

import {
  PROJECTED_CHAIN_TARGET_WIDTH,
  PROJECTED_CHAIN_WINDOW_HEIGHT,
  projectedChainFixture,
} from "../../diagram-canvas/test-support/projectedChainFixture.js";
import {
  canonicalSceneJson,
  OFFICE_SVG_SCHEMA,
  officeGroupId,
  resolveCssValue,
  sha256Hex,
  toOfficeSvg,
} from "../src/index.js";

function sceneInput(collapsed: readonly SceneOccurrenceRef[] = []): SceneLayoutInput {
  const fixture = projectedChainFixture();
  return {
    document: fixture.document,
    presentation: fixture.presentation,
    registry: fixture.registry,
    bindings: fixture.bindings,
    measureLines: fixture.measureLines,
    hints: fixture.hints,
    targetWidth: PROJECTED_CHAIN_TARGET_WIDTH,
    collapsed: [...collapsed],
  };
}

function resolve(collapsed: readonly SceneOccurrenceRef[] = []): SceneModel {
  const input = sceneInput(collapsed);
  const result = layoutScene(input);
  if (result.status !== "laid-out") throw new Error(`refused: ${JSON.stringify(result.refusals)}`);
  return resolveScene(result, input, {
    viewWidth: PROJECTED_CHAIN_TARGET_WIDTH,
    windowHeight: PROJECTED_CHAIN_WINDOW_HEIGHT,
  });
}

/** The E1 fixture exported with its own canonical digest, as a host would. */
function exported(scene: SceneModel = resolve()) {
  return toOfficeSvg(scene, { documentDigest: sha256Hex(canonicalSceneJson(scene)), revision: "rev-1" });
}

/** Every `<g>` of the document that carries an engram kind. */
function elementGroups(svg: string): readonly string[] {
  return [...svg.matchAll(/<g id="([^"]+)" data-engram-kind="([^"]+)">/g)].map((match) => match[0]);
}

describe("toOfficeSvg", () => {
  it("exports ERD pills with the shaft paint and the dark theme surface", () => {
    const { registry, bindings, measureLines } = projectedChainFixture();
    const input = { ...convertEngramErdScene(loadErdFixture("erd-core-4")), registry, bindings, measureLines, collapsed: [] };
    const result = layoutScene(input);
    if (result.status !== "laid-out") throw new Error(JSON.stringify(result.refusals));
    const { svg } = toOfficeSvg(resolveScene(result, input), { tokens: {
      "--st-component-diagramScene-edgeStroke": "#adcdef",
      "--st-component-diagramScene-labelSurface": "#ffffff",
      "--st-semantic-surface-default": "#101820",
    } });
    expect(svg.match(/<polyline [^>]*stroke="#adcdef" stroke-width="1.5"/g)).toHaveLength(3);
    const pills = [...svg.matchAll(/<rect [^>]*height="([\d.]+)" rx="([\d.]+)" fill="#101820" stroke="#adcdef" stroke-width="1.5"/g)];
    expect(pills).toHaveLength(3);
    for (const [, height, radius] of pills) {
      expect(Number(height)).toBe(30);
      expect(Number(radius)).toBe(Number(height) / 2);
    }
  });

  it("emits an SVG 1.1 document with no CSS, no var(), no marker and no foreignObject", () => {
    const { svg } = exported();
    expect(svg.startsWith('<?xml version="1.0" encoding="UTF-8" standalone="no"?>')).toBe(true);
    expect(svg).toContain('xmlns="http://www.w3.org/2000/svg"');
    expect(svg).toContain('version="1.1"');
    expect(svg).toMatch(/width="\d+px" height="\d+px" viewBox="-?[\d.]+ -?[\d.]+ [\d.]+ [\d.]+"/);
    for (const forbidden of ["var(", "<style", "<marker", "foreignObject", "<mask", "<filter", "clipPath", "url(#"]) {
      expect(svg).not.toContain(forbidden);
    }
  });

  it("gives every element group an engram id, an engram kind and an engram title", () => {
    const { svg, baseline } = exported();
    const groups = elementGroups(svg);
    expect(groups.length).toBe(baseline.elements.length);
    for (const element of baseline.elements) {
      expect(svg).toContain(`<g id="${officeGroupId(element.id)}" data-engram-kind="${element.kind}"><title>${element.id}</title><desc>`);
    }
    const kinds = new Set(baseline.elements.map((element) => element.kind));
    expect(kinds).toContain("zone");
    expect(kinds).toContain("card");
    expect(kinds).toContain("edge");
    expect(kinds).toContain("edge-label");
    for (const kind of kinds) {
      expect(["zone", "card", "folded-card", "legend-swatch", "legend-text", "edge", "edge-poly", "edge-label"]).toContain(kind);
    }
  });

  it("paints the cards, not only the frames: text runs keep an explicit font family and fill", () => {
    const { svg } = exported();
    // The parser card: title (32/700) and body (24/400) with Arial in the family.
    expect(svg).toContain(`id="${officeGroupId("occurrence:e.parser")}"`);
    expect(svg).toMatch(/<text [^>]*font-size="32" font-weight="700" font-family="Arial, sans-serif" fill="#172033">Parser<\/text>/);
    expect(svg).toMatch(/<text [^>]*font-size="24" font-weight="400" font-family="Arial, sans-serif" fill="#172033">Reads the note<\/text>/);
    // The border and the accent bar of the card are concrete fills.
    expect(svg).toMatch(/<rect [^>]*fill="#ffffff" stroke="#64748b" stroke-width="2"\/>/);
  });

  it("draws arrowheads as filled paths instead of marker references", () => {
    const { svg } = exported();
    const feed = /<g id="engram-occurrence_r\.lnk-feed"[^>]*>([\s\S]*?)<\/g>/.exec(svg);
    expect(feed).not.toBeNull();
    expect(feed![1]).toMatch(/<polyline [^>]*fill="none" stroke="#0f172a"/);
    // R7 pulls the shaft back 13.5 from the dock. Office gets the same
    // 14.8 × 12.4 world triangle as the scene, including the overlap.
    expect(feed![1]).toContain('points="504,475.75 560,475.75 560,441.75 682.5,441.75"');
    expect(feed![1]).toContain('stroke-width="3.5"');
    expect(feed![1]).toContain('<path d="M696 441.75 L681.2 447.95 L681.2 435.55 Z"');
    expect(feed![1]).toMatch(/fill="#0f172a"\/>$/);
    // `arrowhead: "none"` carries no triangle.
    const handoff = /<g id="engram-occurrence_r\.lnk-handoff"[^>]*>([\s\S]*?)<\/g>/.exec(svg);
    expect(handoff![1]).not.toContain("<path");
  });

  it("resolves theme tokens when given, and falls back otherwise", () => {
    expect(resolveCssValue("var(--a, #fff)", {})).toBe("#fff");
    expect(resolveCssValue("var(--a, #fff)", { "--a": "#123456" })).toBe("#123456");
    expect(resolveCssValue("var(--a, var(--b, #abc))", {})).toBe("#abc");
    expect(resolveCssValue("var(--a, var(--b, #abc))", { "--b": "#0f0" })).toBe("#0f0");
    expect(resolveCssValue("var(--edge, #64748b)", { "--edge": "#111111" })).toBe("#111111");

    const scene = resolve();
    const themed = toOfficeSvg(scene, {
      tokens: { "--st-component-diagramCard-text": "#aa0000", "--st-component-diagramScene-linkStroke": "#00aa00" },
    });
    expect(themed.svg).toContain('fill="#aa0000"');
    expect(themed.svg).toContain('stroke="#00aa00"');
    expect(themed.svg).not.toContain("var(");
  });

  it("emits a folded zone as a folded-card and keeps the element order stable", () => {
    const fixture = projectedChainFixture();
    const folded = resolve([fixture.foldOccurrence]);
    const { baseline, svg } = exported(folded);
    const cards = baseline.elements.filter((element) => element.id === "occurrence:e.workstream");
    expect(cards).toHaveLength(1);
    expect(cards[0]!.kind).toBe("folded-card");
    expect(svg).toContain('data-engram-kind="folded-card"');
    expect(baseline.elements.some((element) => element.id === "occurrence:e.parser")).toBe(false);
    // Frames first, then edges, then boxes: the scene's paint order.
    const kinds = baseline.elements.map((element) => element.kind);
    expect(kinds.indexOf("zone")).toBeLessThan(kinds.indexOf("edge"));
    expect(kinds.indexOf("edge")).toBeLessThan(kinds.indexOf("card"));
  });

  it("writes the engram manifest into <metadata> and a 16:9 page when asked", () => {
    const scene = resolve();
    const { svg, manifest } = exported(scene);
    const metadata = /<metadata id="sentropic-engram">([\s\S]*?)<\/metadata>/.exec(svg);
    expect(metadata).not.toBeNull();
    const parsed = JSON.parse(metadata![1]!.replaceAll("&quot;", '"').replaceAll("&amp;", "&").replaceAll("&lt;", "<").replaceAll("&gt;", ">"));
    expect(parsed.schema).toBe(OFFICE_SVG_SCHEMA);
    expect(parsed.profile).toBe("office-svg");
    expect(parsed.revision).toBe("rev-1");
    expect(parsed.documentDigest).toMatch(/^[0-9a-f]{64}$/);
    expect(parsed.elements).toHaveLength(manifest.elements.length);
    expect(parsed.elements[0]).toEqual(manifest.elements[0]);

    const wide = toOfficeSvg(scene, { page: "16:9" });
    const view = /viewBox="(-?[\d.]+) (-?[\d.]+) ([\d.]+) ([\d.]+)"/.exec(wide.svg)!;
    expect(Number(view[3]) / Number(view[4])).toBeCloseTo(16 / 9, 2);
  });

  it("is byte-stable across calls and does not touch the scene", () => {
    const scene = resolve();
    const before = JSON.stringify(scene, null, 1);
    expect(exported(scene).svg).toBe(exported(scene).svg);
    expect(JSON.stringify(scene, null, 1)).toBe(before);
  });

  it("hashes the canonical scene JSON with the runtime's own sha256", () => {
    const canonical = canonicalSceneJson(resolve());
    expect(sha256Hex("")).toBe(createHash("sha256").update("").digest("hex"));
    expect(sha256Hex(canonical)).toBe(createHash("sha256").update(canonical, "utf8").digest("hex"));
    expect(sha256Hex("é–🦀")).toBe(createHash("sha256").update("é–🦀", "utf8").digest("hex"));
  });
});
