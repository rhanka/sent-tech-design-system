import { entityRef, occurrenceRef } from "@sentropic/diagram-core";
import { describe, expect, it } from "vitest";
import {
  CARD_GEOMETRY, CARD_GEOMETRY_V2, defaultCardMeasure, layoutCard, layoutZone, lineBoxHeight, projectCardProps,
  projectZoneProps, sceneCardMeasure, type ZonePresentationInput,
} from "../../src/presentation/diagramCardModel.js";
import { renderCardSvg } from "../../src/presentation/renderCardSvg.js";
import { renderSceneSvg } from "../../src/presentation/renderSceneSvg.js";
import { buildGenericScene } from "../layout/h2/fixtures/referenceSet.js";

const packageNames = ["@sentropic/engram · src/scrap/import.ts", "@sentropic/engram/memory-substrate"];
const measure = sceneCardMeasure(defaultCardMeasure);
const card = { entityId: "engram", title: "Import", body: ["Read existing records"] };
const width = 434;
const lineHeight = lineBoxHeight(CARD_GEOMETRY.footer.size);

describe("card package footer", () => {
  it.each(packageNames)("should fit %s at a separator inside a 434 px footer", footer => {
    const oneLine = layoutCard({ ...card, footer: "@sentropic/engram" }, measure);
    const { layout } = renderCardSvg({ ...card, footer }, measure);
    expect(measure(footer, "footer", width, 1).lines.length).toBeGreaterThan(1);

    expect(layout.box.height).toBe(oneLine.box.height + lineHeight);
    expect(layout.body).toEqual(oneLine.body);
    expect(layout.ruleY).toBe(oneLine.ruleY);
    expect(layout.footerLines).toHaveLength(2);
    const [first, last] = layout.footerLines;
    expect(first!.text).toMatch(/[/·]$/u);
    expect(first!.text + last!.text).toBe(footer);
    expect(first!.baseline).toBe(oneLine.footerLines[0]!.baseline);
    expect(last!.baseline).toBe(first!.baseline + lineHeight);
    expect(layout.footerBottom).toBe(layout.box.height - CARD_GEOMETRY.borderWidth - CARD_GEOMETRY.footerBottomInset);
    for (const { text, x } of layout.footerLines) {
      expect(x + measure(text, "footer", width, 1).lineWidths![0]!).toBeLessThanOrEqual(layout.contentRight);
    }
    expect(layout.diagnostics).toEqual([]);
  });

  it("should split a segment at a character when a separator would require three lines", () => {
    const footer = "@sentropic/" + "m".repeat(24);
    const layout = layoutCard({ ...card, footer }, measure);
    expect(layout.footerLines).toHaveLength(2);
    expect(layout.footerLines[0]!.text).toMatch(/m$/u);
    expect(layout.footerLines.map(line => line.text).join("")).toBe(footer);
    expect(layout.diagnostics).toEqual([]);
  });

  it("should retain compact geometry and alignment for a wrapped footer", () => {
    const footer = packageNames[1]!;
    const layout = layoutCard({ ...card, body: [], footer, anatomy: "v2", align: "center" }, measure);
    expect(layout.box).toEqual({ width: CARD_GEOMETRY_V2.width, height: CARD_GEOMETRY_V2.height + lineHeight });
    expect(layout.footerLines.map(line => line.anchor)).toEqual(["middle", "middle"]);
    expect(layout.footerLines.map(line => line.text).join("")).toBe(footer);
  });

  it.each([
    { footer: "repo: engram-memory-substrate", lines: ["repo: engram-", "memory-substrate"] },
    { footer: "repo: engram-memory-substrate · src/index.ts", lines: ["repo: engram-", "memory-substrate · src/index.ts"] },
    { footer: "repo: engram-memory-substrate · src/Makefile", lines: ["repo: engram-memory-", "substrate · src/Makefile"] },
    { footer: "repo: @sentropic/engram/memory-substrate", lines: ["repo: @sentropic/engram/", "memory-substrate"] },
    { footer: "repo: sentropic · @sentropic/cluster-mesh", lines: ["repo: sentropic ·…"], legacyFooterCaption: true },
  ])("should render $footer within a 434 px footer", ({ footer, lines, legacyFooterCaption }) => {
    const presentation = { form: "card" as const, text: { title: card.title, footer }, ...(legacyFooterCaption ? { legacyFooterCaption } : {}) };
    const projected = projectCardProps(presentation, card);
    if (projected.kind !== "card") throw new Error("card refused");
    const { layout } = renderCardSvg(projected.props, measure);

    expect(layout.contentRight - CARD_GEOMETRY.headerInset).toBe(width);
    expect(layout.footerLines.map(line => line.text)).toEqual(lines);
    expect(layout.box.height).toBe(CARD_GEOMETRY.height + (lines.length - 1) * lineHeight);
    expect(layout.diagnostics).toMatchObject(legacyFooterCaption ? [{ slot: "footer", reason: "truncated", text: footer }] : []);

    if (legacyFooterCaption) {
      const unmarked = layoutCard({ ...card, footer }, measure);
      expect(unmarked.footerLines.map(line => line.text)).toEqual(["repo: sentropic · @sentropic/", "cluster-mesh"]);
    }
  });

  it("should wrap an unfolded zone footer exactly like the folded one at 466 px", () => {
    const footer = "repo: engram-memory-substrate · src/Makefile";
    const zone: ZonePresentationInput = { form: "container", text: { title: "Zone", footer } };
    // A tall frame so the unfolded footer is placed, not clipped by the floor.
    const zoneLayout = (collapsed: boolean, presentation: ZonePresentationInput = zone) => {
      const projected = projectZoneProps(presentation, { entityId: "zone", collapsed, width: 466, ...(collapsed ? {} : { height: 400 }) });
      if (projected.kind !== "zone") throw new Error("zone refused");
      return layoutZone(projected.props, measure);
    };
    const footerLines = (layout: ReturnType<typeof zoneLayout>) =>
      (layout.collapsed ? layout.card!.footerLines : layout.header!.footer).map(line => line.text);
    const [folded, unfolded] = [true, false].map(collapsed => zoneLayout(collapsed));

    expect(footerLines(unfolded!)).toEqual(["repo: engram-memory-", "substrate · src/Makefile"]);
    expect(footerLines(unfolded!).join("")).toBe(footer);
    expect(unfolded!.diagnostics).toEqual([]);
    // Both lines stay on the canvas, one line box apart, under their own rule.
    const [first, last] = unfolded!.header!.footer;
    expect(last!.baseline).toBe(first!.baseline + lineHeight);
    expect(first!.baseline + CARD_GEOMETRY.footer.size).toBeLessThanOrEqual(unfolded!.header!.footerBottom);
    expect(unfolded!.header!.footerRuleY).toBeLessThanOrEqual(first!.baseline - CARD_GEOMETRY.footer.size);
    for (const line of unfolded!.header!.footer) expect(line.x).toBeGreaterThanOrEqual(unfolded!.box.x);

    // The folded card keeps a complete, untruncated footer for the same text.
    expect(folded!.diagnostics).toEqual([]);
    expect(folded!.card!.footerLines.find(line => line.text.includes("…"))).toBeUndefined();
    expect(folded!.card!.footerLines.map(line => line.text).join("")).toBe(footer);

    // Only an explicitly marked historical caption keeps the one-line allocation.
    const marked = [true, false].map(collapsed => zoneLayout(collapsed, { ...zone, legacyFooterCaption: true }));
    expect(marked.map(footerLines)).toEqual([["repo:…"], ["repo:…"]]);
    for (const layout of marked) {
      expect(layout.diagnostics).toMatchObject([{ code: "zone-overflow", slot: "footer", reason: "truncated", text: footer }]);
    }
  });

  it("should wrap the same package path when the label changes", () => {
    const footer = "paquet: engram-memory-substrate · src/Makefile";
    const layout = layoutCard({ ...card, footer }, measure);
    expect(layout.footerLines.map(line => line.text)).toEqual(["paquet: engram-memory-", "substrate · src/Makefile"]);
  });

  it("should grow past two lines and keep the full package name visible and accessible", () => {
    const footer = "@scope/" + "m".repeat(100);
    const rendered = renderCardSvg({ ...card, footer }, measure);
    if (rendered.kind !== "rendered") throw new Error("card refused");
    const lines = rendered.layout.footerLines.map(line => line.text);
    expect(lines).toHaveLength(7);
    expect(lines.join("")).toBe(footer);
    expect(rendered.layout.box.height).toBe(CARD_GEOMETRY.height + 6 * lineHeight);
    expect(rendered.diagnostics).toEqual([]);
    expect(rendered.svg).toContain(`<title>Import\nRead existing records\n${footer}</title>`);
    expect(rendered.svg).toContain(`aria-description="Import\nRead existing records\n${footer}"`);
  });

  it("should preserve child insets and row alignment as a footer grows in the static scene", () => {
    const [zone, first, sibling, next] = [entityRef("zone"), entityRef("first"), entityRef("sibling"), entityRef("next")];
    const fixture = buildGenericScene({
      id: "card-footer-rows", carries: [], anatomy: "v1", relations: [],
      entities: [{ id: "zone", container: true }, ...["first", "sibling", "next"].map(id => ({ id, parent: "zone" }))],
      hintsV2: { vocabulary: "ds-layout-hints@2", mode: "stage-columns", grids: {
        root: { transverse_bands: [{ id: "main", items: [zone] }] },
        [zone]: {
          stage_columns: ["a", "b"], transverse_bands: [{ id: "top", items: [first, sibling] }, { id: "bottom", items: [next] }],
          cells: { [first]: { column: "a", align: "start" }, [sibling]: { column: "b", align: "end" }, [next]: { column: "a" } },
        },
      } },
    });
    const occurrence = occurrenceRef("e.first");
    const withFooter = (footer: string) => {
      const entry = fixture.presentation.entities[occurrence]!;
      return renderSceneSvg({ ...fixture, collapsed: [], presentation: { ...fixture.presentation,
        entities: { ...fixture.presentation.entities, [occurrence]: { ...entry, text: { ...entry.text, footer } } },
      } });
    };
    const before = withFooter("@sentropic/engram");
    const after = withFooter(packageNames[1]!);
    const rect = ({ scene }: typeof before, id: string) => scene.nodes.find(node => node.occurrence === occurrenceRef(`e.${id}`))!.rect;
    const bottom = (box: ReturnType<typeof rect>) => box.y + box.height;
    const [a, b, c, frame] = ["first", "sibling", "next", "zone"].map(id => rect(after, id));
    expect(a!.height).toBe(rect(before, "first").height + lineHeight);
    expect(bottom(a!)).toBe(bottom(b!));
    expect(a!.y - frame!.y).toBe(rect(before, "first").y - rect(before, "zone").y);
    expect(c!.y - bottom(a!)).toBe(rect(before, "next").y - bottom(rect(before, "first")));
    expect(bottom(frame!) - bottom(c!)).toBe(bottom(rect(before, "zone")) - bottom(rect(before, "next")));
    expect(after.result.measurements?.slots.find(slot => slot.occurrence === occurrence && slot.role === "footer")?.layout)
      .toMatchObject({ lines: ["@sentropic/engram/", "memory-substrate"], height: 2 * lineHeight, overflow: false });
    expect(after.svg).toMatch(/data-entity="entity:first" width="460" height="231\.1875"/u);
    expect(after.svg).toMatch(/class="st-diagramCard-footer"[^>]*>@sentropic\/engram\/<\/text>/u);
    expect(after.svg).toMatch(/class="st-diagramCard-footer"[^>]*>memory-substrate<\/text>/u);
  });
});

describe("v1 component origin", () => {
  const desk = {
    anatomy: "v1" as const, entityId: "desk", kicker: "Staff", title: "Service desk",
    body: ["Record pickup"],
  };
  const origin = "Source · Central library operations and circulation register";

  it.each([true, false])("keeps normal type for one line with preferAtomic=%s", preferAtomic => {
    const footer = "Source · Library";
    const layout = layoutCard({ ...desk, footer, preferAtomic }, measure);
    expect(layout.box).toEqual({ width: CARD_GEOMETRY.width, height: CARD_GEOMETRY.height });
    expect(layout.footerLines).toMatchObject([{ text: footer, size: CARD_GEOMETRY.footer.size }]);
    expect(layout.body[0]?.size).toBe(CARD_GEOMETRY.body.size);
    expect(layout.diagnostics).toEqual([]);
  });

  it.each([true, false])("wraps a two-line origin with preferAtomic=%s", preferAtomic => {
    const layout = layoutCard({ ...desk, footer: origin, preferAtomic }, measure);
    expect(layout.box).toEqual({
      width: CARD_GEOMETRY.width,
      height: CARD_GEOMETRY.height + (preferAtomic ? 0 : lineHeight),
    });
    expect(layout.footerLines).toHaveLength(2);
    expect(layout.footerLines.map(line => line.text).join(preferAtomic ? " " : "")).toBe(origin);
    expect(layout.body[0]?.size).toBe(preferAtomic ? 18 : CARD_GEOMETRY.body.size);
    const size = preferAtomic ? 18 : CARD_GEOMETRY.footer.size;
    expect(layout.footerLines.map(line => line.size)).toEqual([size, size]);
    expect(layout.footerLines[1]!.baseline - layout.footerLines[0]!.baseline).toBe(lineBoxHeight(size));
    expect(layout.diagnostics).toEqual([]);
  });

  it("keeps the full growing layout when the compact retry cannot fit", () => {
    const footer = [origin, origin, origin].join(" ");
    const layout = layoutCard({ ...desk, footer, preferAtomic: true }, measure);
    expect(layout).toEqual(layoutCard({ ...desk, footer, preferAtomic: false }, measure));
    expect(layout.box.height).toBeGreaterThan(CARD_GEOMETRY.height);
    expect(layout.footerLines.map(line => line.text).join(" ")).toBe(footer);
  });
});
