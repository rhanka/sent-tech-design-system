import { beforeAll, describe, expect, it } from "vitest";
import { diagramGeometryDiagnostics, drawDossierDiagram, prepareDossierDiagram } from "../src/focus-diagrams/diagram-layout.js";
import { readDossierScene } from "../src/focus-diagrams/diagram-source.js";
import { renderDossierDiagramSvg } from "../src/focus-diagrams/diagram-svg.js";
import { body, libraryScene, origin } from "./fixtures/focus-v1-cards.js";

const readLibrary = () => readDossierScene("library", libraryScene());

describe.each([360, 390, 412])("Focus v1 cards at %i px", targetWidth => {
  let phone: ReturnType<typeof prepareDossierDiagram>;
  beforeAll(() => {
    phone = prepareDossierDiagram("library", "Library", readLibrary(), { targetWidth });
  });

  it("keeps the painted card and all body lines inside the phone column", () => {
    const { expanded, folded } = phone;
    for (const drawing of [expanded, folded]) {
      expect(diagramGeometryDiagnostics(drawing)).toEqual([]);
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

it("preserves the desktop v1 columns and card size", () => {
  const { expanded } = prepareDossierDiagram("library", "Library", readLibrary());
  const cards = expanded.scene.nodes.filter(node => node.kind === "card");
  expect(cards.map(node => node.rect.x).sort((a, b) => a - b)).toEqual([16, 604, 1192]);
  for (const card of cards) expect(card.rect).toMatchObject({ width: 460, height: 200 });
  expect(expanded.svg).toContain('viewBox="-2 -2 1672 363.375"');
});

it.each([origin, "Source · Central library operations and circulation register"])(
  "reserves space for %s inside wide and narrow v1 cards", source => {
    const result = renderDossierDiagramSvg({ id: "library", scene: libraryScene(source) });
    for (const { expandedSvg } of [result.wide, result.narrow]) {
      expect(expandedSvg.match(/class="st-diagramCard"[^>]* width="460" height="200"/g)).toHaveLength(3);
      const bodyLines = [...expandedSvg.matchAll(/class="st-diagramCard-body"[^>]*>([^<]*)</g)];
      expect(bodyLines.map(m => m[1]).join(" ")).toBe([body, body, body].join(" "));
      const lines = [...expandedSvg.matchAll(/class="st-diagramCard-footer"[^>]*>([^<]*)</g)];
      expect(lines.map(m => m[1]).join(" ")).toBe([source, source, source].join(" "));
    }
  });
