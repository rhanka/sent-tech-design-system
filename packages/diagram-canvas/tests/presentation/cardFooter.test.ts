import { entityRef, occurrenceRef } from "@sentropic/diagram-core";
import { describe, expect, it } from "vitest";
import {
  CARD_GEOMETRY, CARD_GEOMETRY_V2, defaultCardMeasure, layoutCard, lineBoxHeight, sceneCardMeasure,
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

  it.each([undefined, "v2"] as const)("should keep a legacy caption in one line with anatomy %s", anatomy => {
    const footer = "repo: sentropic · @sentropic/cluster-mesh";
    const layout = layoutCard({ ...card, footer, ...(anatomy === undefined ? {} : { anatomy }) }, measure);
    expect(layout.box.height).toBe(CARD_GEOMETRY.height);
    expect(layout.footerLines).toHaveLength(1);
    expect(layout.diagnostics).toMatchObject([{ slot: "footer", reason: "truncated", text: footer }]);
  });

  it("should wrap a repo label followed by a package path in a 434 px footer", () => {
    const footer = "repo: @sentropic/engram/memory-substrate";
    const layout = layoutCard({ ...card, footer }, measure);

    expect(layout.footerLines.map(line => line.text)).toEqual(["repo: @sentropic/engram/", "memory-substrate"]);
    expect(layout.box.height).toBe(CARD_GEOMETRY.height + lineHeight);
    expect(layout.diagnostics).toEqual([]);
  });

  it("should wrap a repo label followed by an unscoped package name at a hyphen", () => {
    const footer = "repo: engram-memory-substrate";
    const layout = layoutCard({ ...card, footer }, measure);

    expect(layout.footerLines.map(line => line.text)).toEqual(["repo: engram-", "memory-substrate"]);
    expect(layout.box.height).toBe(CARD_GEOMETRY.height + lineHeight);
    expect(layout.diagnostics).toEqual([]);
  });

  it.each([
    ["repo: engram-memory-substrate · src/index.ts", "repo: engram-", "memory-substrate · src/index.ts"],
    ["repo: engram-memory-substrate · src/Makefile", "repo: engram-memory-", "substrate · src/Makefile"],
    ["repo: engram-memory-substrate · import", "repo: engram-", "memory-substrate · import"],
  ])("should show %s in full across two footer lines", (footer, first, second) => {
    const { layout } = renderCardSvg({ ...card, footer }, measure);

    expect(layout.footerLines.map(line => line.text)).toEqual([first, second]);
    expect(layout.box.height).toBe(CARD_GEOMETRY.height + lineHeight);
    expect(layout.diagnostics).toEqual([]);
  });

  it("should report the measured height of a footer that needs seven lines", () => {
    const footer = "@scope/" + "m".repeat(100);
    const layout = layoutCard({ ...card, footer }, measure);

    expect(measure(footer, "footer", width, 2).lines).toHaveLength(7);
    expect(layout.diagnostics).toMatchObject([{
      slot: "footer", reason: "truncated", neededPx: 7 * lineHeight, allocatedPx: 2 * lineHeight,
    }]);
  });

  it("should ellipsize only the second line when three lines are needed and expose the full footer", () => {
    const footer = "@sentropic/" + "m".repeat(32);
    expect(measure(footer, "footer", width, 2).lines).toHaveLength(3);
    const rendered = renderCardSvg({ ...card, footer }, measure);
    if (rendered.kind !== "rendered") throw new Error("card refused");
    const lines = rendered.layout.footerLines.map(line => line.text);
    expect(lines).toHaveLength(2);
    expect(lines[0]).not.toContain("…");
    expect(lines[1]).toMatch(/…$/u);
    expect(footer.startsWith(lines.join("").slice(0, -1))).toBe(true);
    expect(rendered.diagnostics).toMatchObject([{ slot: "footer", reason: "truncated", text: footer }]);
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
