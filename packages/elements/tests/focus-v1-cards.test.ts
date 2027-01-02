import { createHash } from "node:crypto";
import { CARD_GEOMETRY } from "@sentropic/diagram-canvas/diagramCardModel";
import {
  ARCHIMATE_MAX_DISPLAY_SCALE,
  ARCHIMATE_MIN_READABLE_SCALE,
  ARCHIMATE_SCENE_METRICS,
} from "@sentropic/diagram-canvas/diagram-render";
import { beforeAll, describe, expect, it } from "vitest";
import { diagramGeometryDiagnostics, drawDossierDiagram, prepareDossierDiagram } from "../src/focus-diagrams/diagram-layout.js";
import { readDossierScene } from "../src/focus-diagrams/diagram-source.js";
import { renderDossierDiagramSvg } from "../src/focus-diagrams/diagram-svg.js";
import { body, genericDeskScene, libraryScene, origin, twoLineOrigin } from "./fixtures/focus-v1-cards.js";

const readLibrary = () => readDossierScene("library", libraryScene());

describe.each([360, 390, 412])("Focus v1 cards at %i px", targetWidth => {
  let phone: ReturnType<typeof prepareDossierDiagram>;
  beforeAll(() => {
    phone = prepareDossierDiagram("library", "Library", readLibrary(), { targetWidth });
  });

  it("keeps the painted card and all body lines inside the phone column", () => {
    const { expanded, folded, layout } = phone;
    expect(layout.metrics).toEqual(ARCHIMATE_SCENE_METRICS);
    const zones = expanded.scene.nodes.filter(node => node.kind === "zone");
    expect(zones).toHaveLength(3);
    for (const zone of zones) expect(zone.presentation?.fixedComponent).toBeUndefined();
    for (const drawing of [expanded, folded]) {
      expect(diagramGeometryDiagnostics(drawing)).toEqual([]);
      const scale = Number(drawing.svg.match(/data-display-scale="([^"]+)"/)?.[1]);
      expect(scale).toBeGreaterThanOrEqual(ARCHIMATE_MIN_READABLE_SCALE);
      expect(scale).toBeLessThanOrEqual(ARCHIMATE_MAX_DISPLAY_SCALE);
      expect(Number(drawing.svg.match(/<svg[^>]* width="([^"]+)"/)?.[1])).toBeLessThanOrEqual(targetWidth);
    }
    const cards = expanded.scene.nodes.filter(node => node.kind === "card");
    expect(cards).toHaveLength(3);
    for (const card of cards) expect(card.rect.width).toBe(460);
    const lines = [...expanded.svg.matchAll(/class="st-diagramCard-body"[^>]*>([^<]*)</g)];
    expect(lines.map(m => m[1]).join(" ")).toBe([body, body, body].join(" "));
  });

  it("rejects an allocation that fits while its painted card escapes the zone and canvas", () => {
    const { layout } = phone;
    // Replay the old phone cap. The allocated leaf fits, but its nested SVG
    // still paints a 460-unit card into a zone at most 380 units wide.
    const capped = drawDossierDiagram("library", "Library", { ...layout, phoneKeepsWideCards: false }, []);
    const codes = diagramGeometryDiagnostics(capped).map(d => d.code);
    expect(codes).toContain("card-outside-zone");
    expect(codes).toContain("card-outside-viewbox");
    expect(codes).toContain("card-text-clipped");
  });

  it("reports a clipped line even when every card fits", () => {
    const { expanded } = phone;
    const components = new Map(expanded.components);
    const card = expanded.scene.nodes.find(node => node.kind === "card")!;
    const layout = components.get(card.occurrence)!;
    if ("collapsed" in layout) throw new Error("Expected a leaf card");
    components.set(card.occurrence, { ...layout, body: [{ ...layout.body[0]!, x: layout.box.width }] });
    expect(diagramGeometryDiagnostics({ ...expanded, components })).toEqual([
      expect.objectContaining({ code: "card-text-clipped", entityId: card.entity }),
    ]);
  });
});

// Complete SVG from prepareDossierDiagram. The generic reference is from
// 308536d39. ArchiMate now uses the title-based 100% ceiling.
// Both fixtures declare v1 with a wrapped footer. ArchiMate uses its notation
// on desktop, while the generic component grows to show both footer lines.
it.each([
  {
    profile: "archimate@2", scene: libraryScene(twoLineOrigin),
    expanded: "3282cec69a3968c69fdf06df89cf420797d88dfa185640af1711df70f9b5e78d",
    folded: "6ec8405a97df2a79ccb675b0a4c381b1cfa1b49b871a6ffe518da494740823c7",
  },
  {
    profile: "generic@2", scene: genericDeskScene(),
    expanded: "4ea5f9369a326e4f711609d397632802354b71c9a5fb6d22d1faa2b8c6e48d0e",
    folded: "4ea5f9369a326e4f711609d397632802354b71c9a5fb6d22d1faa2b8c6e48d0e",
  },
])("matches the base desktop SVG for $profile", fixture => {
  const desktop = prepareDossierDiagram("library", "Library", readDossierScene("library", fixture.scene));
  for (const state of ["expanded", "folded"] as const) {
    if (fixture.profile === "archimate@2") expect(desktop[state].svg).toContain(`data-display-scale="${ARCHIMATE_MAX_DISPLAY_SCALE}"`);
    expect(createHash("sha256").update(desktop[state].svg).digest("hex")).toBe(fixture[state]);
  }
});

it("keeps generic v1 footer type on phones", () => {
  const scene = readDossierScene("library", genericDeskScene());
  const { expanded } = prepareDossierDiagram("library", "Library", scene, { targetWidth: 412 });
  expect(expanded.scene.nodes[0]?.presentation?.fixedComponent).toBeUndefined();
  const card = expanded.components?.get(expanded.scene.nodes[0]!.occurrence);
  if (!card || "collapsed" in card) throw new Error("Expected a generic card");
  expect(card.footerLines.map(line => line.size)).toEqual([CARD_GEOMETRY.footer.size, CARD_GEOMETRY.footer.size]);
  expect(card.footerLines.map(line => line.text).join("")).toBe(twoLineOrigin);
});

it.each([origin, twoLineOrigin])("reserves space for %s inside the fixed phone card", source => {
  const { expandedSvg } = renderDossierDiagramSvg({ id: "library", scene: libraryScene(source) }).narrow;
  // Mirror the Focus kit's component size check against the painted SVG.
  const { width, height } = CARD_GEOMETRY;
  expect({ width, height }).toEqual({ width: 460, height: 200 });
  const cards = [...expandedSvg.matchAll(/class="st-diagramCard"[^>]* width="([^"]+)" height="([^"]+)"/g)];
  expect(cards.map(([, w, h]) => [Number(w), Number(h)])).toEqual(Array(3).fill([width, height]));
  const bodyLines = [...expandedSvg.matchAll(/class="st-diagramCard-body"[^>]*>([^<]*)</g)];
  expect(bodyLines.map(m => m[1]).join(" ")).toBe([body, body, body].join(" "));
  const lines = [...expandedSvg.matchAll(/class="st-diagramCard-footer"[^>]*>([^<]*)</g)];
  expect(lines.map(m => m[1]).join(" ")).toBe([source, source, source].join(" "));
});

it("refuses a fixed v1 card when the complete origin cannot fit", () => {
  const scene = libraryScene([twoLineOrigin, twoLineOrigin, twoLineOrigin].join(" "));
  expect(() => renderDossierDiagramSvg({ id: "library", scene })).toThrowError(expect.objectContaining({
    code: "diagram-layout-refused",
    message: expect.stringMatching(/desk.*460 × 200.*shorten.*footer/i),
    diagnostics: expect.arrayContaining([expect.objectContaining({ code: "fixed-card-size", entityId: expect.stringMatching(/\.desk$/) })]),
  }));
});
