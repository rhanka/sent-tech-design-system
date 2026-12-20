import { readFileSync } from "node:fs";
import { ARCHIMATE2_PROFILE_ID, createDocument, documentRef, entityRef, enumeration, text, type Entity } from "@sentropic/diagram-core";
import { describe, expect, it } from "vitest";
import { ARCHIMATE_CARD, ARCHIMATE_GAP } from "../../src/layout/archimateGeometry.js";
import { ARCHIMATE_LEGIBLE_PX, ARCHIMATE_SHEET_MIN_GAP, ARCHIMATE_SHEET_SCALE, archimateLegibleType, fitArchimateSheet, routeArchimateSheet, type ArchimateSparxNodeInput } from "../../src/archimate-sheet.js";
import { ARCHIMATE_SPARX_GEOMETRY, archimateTextOverflow, renderArchimateSparxCard } from "../../src/presentation/archimate-sparx.js";
import { defaultCardMeasure, sceneCardMeasure } from "../../src/presentation/diagramCardModel.js";

const profile = ARCHIMATE2_PROFILE_ID;
const measure = sceneCardMeasure(defaultCardMeasure);
const names = [
  "Customer onboarding", "Reference data stewardship and quality monitoring", "Party", "Golden record consolidation",
  "Identity resolution", "Counterparty", "Master data governance committee", "Synchronisation",
];
const entities = names.map((name, index): Entity => ({
  id: entityRef(`e${String(index)}`), profile, type: index % 2 === 0 ? "business-process" : "application-component",
  attributes: { name: text(name), layer: enumeration(index % 2 === 0 ? "business" : "application") },
}));
const document = {
  ...createDocument({ documentId: documentRef("sheet"), profileRefs: [profile] }),
  entities: Object.fromEntries(entities.map((entity) => [entity.id, entity])),
};
const cards = entities.map((entity, index) => ({ document, entity: entity.id, text: { title: names[index]!, kicker: index % 2 === 0 ? "Business process" : "Application component" }, measure }));
const attr = (svg: string, role: string, name: string) => new RegExp(`data-archimate-role="${role}"[^>]*? ${name}="([^"]*)"`).exec(svg)?.[1];

describe("archimate@2 card type roles", () => {
  const first = cards[0]!;
  it("matches the 0.32.0 card SVG byte for byte with legacy metrics", () => {
    const expected = readFileSync(new URL("../fixtures/archimate-card-v0.32.0.svg", import.meta.url), "utf8");
    const card = { ...first, width: 260, height: 146.25, text: { ...first.text, body: "Open a new customer record." } };
    const fit = fitArchimateSheet({ cards: [card], columns: 1, displayWidth: 1200, metrics: "legacy" });
    const routed = routeArchimateSheet({ boxes: new Map(), relations: [], ...fit });
    expect(fit.type).toEqual({ title: 20, kicker: 12 });
    expect(routed.metrics).toBe("legacy");
    expect(renderArchimateSparxCard({ ...card, metrics: "legacy" })).toBe(expected);
    expect(renderArchimateSparxCard({ ...card, ...fit })).toBe(expected);
    expect(renderArchimateSparxCard(card)).not.toBe(expected);
  });

  // The expected SVGs come from the painter at diagram-canvas-v0.32.0.
  it.each([
    {
      name: "a dogear card without body text",
      fixture: "archimate-dogear-no-body-v0.32.0.svg",
      card: {
        ...first,
        document: {
          ...document,
          entities: { ...document.entities, [first.entity]: { ...entities[0]!, type: "artifact", attributes: { name: text("Customer record"), layer: enumeration("technology") } } },
        },
        text: { title: "Customer record", kicker: "Artifact" },
        width: 260,
        height: 146.25,
      },
    },
    {
      name: "a narrow card with a long type label",
      fixture: "archimate-narrow-card-v0.32.0.svg",
      card: { ...cards[1]!, width: 124, height: 90, text: { ...cards[1]!.text, title: "Party registry" } },
    },
  ] satisfies readonly { name: string; fixture: string; card: ArchimateSparxNodeInput }[])("matches the 0.32.0 SVG for $name", ({ fixture, card }) => {
    const expected = readFileSync(new URL(`../fixtures/${fixture}`, import.meta.url), "utf8");
    expect(renderArchimateSparxCard({ ...card, metrics: "legacy" })).toBe(expected);
  });

  it("paints the validated card when no roles are given", () => {
    const plain = renderArchimateSparxCard({ ...first, width: ARCHIMATE_CARD.width, height: ARCHIMATE_CARD.height });
    const same = renderArchimateSparxCard({ ...first, width: ARCHIMATE_CARD.width, height: ARCHIMATE_CARD.height, type: { title: 26, kicker: 18 } });
    expect(attr(plain, "title", "font-size")).toBe("26");
    expect(attr(plain, "kicker", "font-size")).toBe("18");
    expect(same).toBe(plain);
  });

  it("paints the name and the type label at the roles it is given, the header row following the label", () => {
    const svg = renderArchimateSparxCard({ ...first, width: 400, height: 225, type: { title: 34, kicker: 28 } });
    expect(attr(svg, "title", "font-size")).toBe("34");
    expect(attr(svg, "kicker", "font-size")).toBe("28");
    const icon = Math.round(ARCHIMATE_SPARX_GEOMETRY.icon * 28 / 18 * 10) / 10;
    expect(Number(/data-archimate-header="([^"]*)"/.exec(svg)?.[1])).toBeCloseTo(icon + 2 * ARCHIMATE_SPARX_GEOMETRY.inset, 1);
    expect(svg).toContain(`scale(${String(icon / 16)})`);
  });

  it("wraps a long type label on two lines beside the icon when the roles allow it, and grows the header row", () => {
    const component = cards[1]!;
    const box = { width: ARCHIMATE_CARD.width, height: ARCHIMATE_CARD.height };
    const oneLine = { ...component, ...box, type: { title: 20, kicker: 17.4 } };
    expect(archimateTextOverflow(oneLine).map((item) => item.slot)).toEqual(["kicker"]);
    expect(renderArchimateSparxCard(oneLine)).toContain("…");
    const twoLines = { ...component, ...box, text: { ...component.text, title: "Party" }, type: { title: 20, kicker: 17.4, kickerLines: 2 as const } };
    expect(archimateTextOverflow(twoLines)).toEqual([]);
    const svg = renderArchimateSparxCard(twoLines);
    expect([...svg.matchAll(/data-archimate-role="kicker"[^>]*>([^<]*)</g)].map((match) => match[1])).toEqual(["APPLICATION", "COMPONENT"]);
    const lineHeight = Math.round(20 * 17.4 / 18 * 10) / 10;
    expect(Number(/data-archimate-header="([^"]*)"/.exec(svg)?.[1])).toBeCloseTo(2 * lineHeight + 2 * ARCHIMATE_SPARX_GEOMETRY.inset, 1);
    // A label that fits one line keeps the one-line header row.
    const short = renderArchimateSparxCard({ ...cards[0]!, ...box, text: { title: "Party", kicker: "Process" }, type: { title: 20, kicker: 17.4, kickerLines: 2 } });
    expect(Number(/data-archimate-header="([^"]*)"/.exec(short)?.[1])).toBeCloseTo(28 * 17.4 / 18 + 2 * ARCHIMATE_SPARX_GEOMETRY.inset, 1);
  });

  it("reports a name the larger role no longer fits", () => {
    const long = cards[1]!;
    const box = { width: ARCHIMATE_CARD.width, height: ARCHIMATE_CARD.height };
    expect(archimateTextOverflow({ ...long, ...box })).toEqual([]);
    expect(archimateTextOverflow({ ...long, ...box, type: { title: 40, kicker: 12 } }).map((item) => item.slot)).toContain("title");
  });
});

describe("archimateLegibleType", () => {
  it("keeps the validated roles where the scale already shows them at 12 and 10 CSS px", () => {
    expect(archimateLegibleType(1)).toEqual({ title: 26, kicker: 18 });
    expect(archimateLegibleType(10 / 12)).toEqual({ title: 26, kicker: 18 });
  });

  it("raises each role to its on-screen floor at a small scale", () => {
    for (const scale of [0.6, 0.4, 0.31, 0.15, 0.09]) {
      const type = archimateLegibleType(scale);
      expect(type.title * scale).toBeGreaterThanOrEqual(ARCHIMATE_LEGIBLE_PX.title);
      expect(type.kicker * scale).toBeGreaterThanOrEqual(ARCHIMATE_LEGIBLE_PX.kicker);
      expect(type.title * scale).toBeLessThan(Math.max(26 * scale, ARCHIMATE_LEGIBLE_PX.title) + 0.11 * scale);
    }
    expect(archimateLegibleType(0.5)).toEqual({ title: 26, kicker: 20, kickerLines: 2 });
  });

  it("keeps the validated roles for a scale that is not a positive number", () => {
    for (const scale of [0, -1, Number.NaN, Number.POSITIVE_INFINITY]) expect(archimateLegibleType(scale)).toEqual({ title: 26, kicker: 18 });
  });
});

describe("fitArchimateSheet", () => {
  it.each([Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY, -1, Number.MAX_VALUE])(
    "uses the default for an invalid gap of %s",
    (invalid) => {
      const input = { cards, columns: 5, displayWidth: 996 };
      const fit = fitArchimateSheet(input);
      expect(fitArchimateSheet({ ...input, gap: invalid })).toEqual(fit);
      expect(fitArchimateSheet({ ...input, minGap: invalid })).toEqual(fit);
    },
  );

  it("shows every name whole at 12 CSS px and every type label at 10 CSS px on the fitted sheet", () => {
    for (const [columns, displayWidth] of [[3, 996], [4, 996], [5, 996], [5, 1288], [4, 640]] as const) {
      const fit = fitArchimateSheet({ cards, columns, displayWidth });
      expect(fit.legible).toBe(true);
      expect(fit.whole).toBe(true);
      expect(fit.titlePx).toBeGreaterThanOrEqual(ARCHIMATE_LEGIBLE_PX.title);
      expect(fit.kickerPx).toBeGreaterThanOrEqual(ARCHIMATE_LEGIBLE_PX.kicker);
      expect(fit.width / fit.height).toBeCloseTo(16 / 9, 2);
      expect(fit.gap).toBeGreaterThanOrEqual(ARCHIMATE_SHEET_MIN_GAP);
      expect(fit.gap).toBeLessThanOrEqual(ARCHIMATE_GAP);
      expect(fit.sheetWidth).toBe(columns * fit.width + (columns + 1) * fit.gap);
      expect(fit.fitScale).toBeCloseTo(displayWidth / fit.sheetWidth, 9);
      for (const card of cards) {
        const input = { ...card, width: fit.width, height: fit.height, type: fit.type };
        expect(archimateTextOverflow(input)).toEqual([]);
        const svg = renderArchimateSparxCard(input);
        expect(svg).not.toContain("…");
        expect(svg).not.toContain("data-archimate-truncated");
        // No break inside a word: every painted line is made of whole words of the name.
        const words = new Set(card.text.title.split(/\s+/));
        for (const line of [...svg.matchAll(/data-archimate-role="title"[^>]*>([^<]*)</g)].map((match) => match[1]!)) {
          for (const word of line.split(/\s+/)) expect(words.has(word)).toBe(true);
        }
      }
    }
  });

  it("fits the long names at five columns on a 996 px page with the tightest gap", () => {
    const fit = fitArchimateSheet({ cards, columns: 5, displayWidth: 996 });
    expect(fit).toMatchObject({ width: 300, height: 168.75, gap: ARCHIMATE_SHEET_MIN_GAP, legible: true, whole: true });
    expect(fit.type).toEqual({ title: 26, kicker: 18 });
    expect(fit.fitScale).toBeCloseTo(996 / 1788, 9);
    expect(fit.fitScale).toBeLessThan(ARCHIMATE_SHEET_SCALE);
    // A host whose frames need the full gap keeps it, at a smaller scale and larger roles.
    const framed = fitArchimateSheet({ cards, columns: 5, displayWidth: 996, minGap: ARCHIMATE_GAP });
    expect(framed).toMatchObject({ width: 300, gap: ARCHIMATE_GAP, legible: true, whole: true });
    expect(framed.type).toEqual({ title: 26, kicker: 19.4, kickerLines: 2 });
    expect(framed.fitScale).toBeCloseTo(996 / 1932, 9);
  });

  it("keeps the preferred gap when the sheet reaches its design scale with it", () => {
    expect(fitArchimateSheet({ cards, columns: 4, displayWidth: 996 })).toMatchObject({ gap: ARCHIMATE_GAP, width: 300 });
    expect(fitArchimateSheet({ cards, columns: 4, displayWidth: 996 }).fitScale).toBeGreaterThanOrEqual(ARCHIMATE_SHEET_SCALE);
  });

  it("keeps the validated card where the page shows it large enough", () => {
    const short = cards.filter((_card, index) => index !== 1 && index !== 6 && index !== 7);
    const fit = fitArchimateSheet({ cards: short, columns: 3, displayWidth: 1200 });
    expect(fit).toMatchObject({ width: ARCHIMATE_CARD.width, height: ARCHIMATE_CARD.height, type: { title: 26, kicker: 18 }, legible: true, whole: true });
    expect(fit.fitScale).toBeGreaterThan(1);
  });

  it("uses a smaller scale and larger roles when the host pins a wider gap", () => {
    const tight = fitArchimateSheet({ cards, columns: 5, displayWidth: 996 });
    expect(fitArchimateSheet({ cards, columns: 5, displayWidth: 996, gap: 208 }).gap).toBeLessThan(208);
    const wide = fitArchimateSheet({ cards, columns: 5, displayWidth: 996, gap: 208, minGap: 208 });
    expect(wide.fitScale).toBeLessThan(tight.fitScale);
    expect(wide.type.title).toBeGreaterThan(tight.type.title);
    expect(wide.titlePx).toBeGreaterThanOrEqual(ARCHIMATE_LEGIBLE_PX.title);
  });

  it("says so when the display is too narrow for the columns, and still shows every name whole", () => {
    const fit = fitArchimateSheet({ cards, columns: 12, displayWidth: 600 });
    expect(fit.legible).toBe(false);
    expect(fit.whole).toBe(true);
    expect(fit.type).toEqual({ title: 26, kicker: 18 });
    expect(fit.titlePx).toBeLessThan(ARCHIMATE_LEGIBLE_PX.title);
    expect(fit.titlePx).toBeCloseTo(26 * fit.fitScale, 2);
  });

  it("is deterministic", () => {
    expect(fitArchimateSheet({ cards, columns: 5, displayWidth: 996 })).toEqual(fitArchimateSheet({ cards: [...cards].reverse(), columns: 5, displayWidth: 996 }));
  });
});
