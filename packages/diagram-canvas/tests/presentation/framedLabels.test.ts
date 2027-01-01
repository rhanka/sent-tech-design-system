import { describe, expect, it } from "vitest";
import type { LineMeasurer } from "../../src/layout/measure.js";
import { FRAMED_LABEL_CLEARANCE, seatFramedLabels } from "../../src/presentation/framedLabels.js";

/** Ten units per character, whole words, no limit on the line count. */
const measure: LineMeasurer = ({ text, availableWidth }) => {
  const lines: string[] = [];
  for (const word of text.split(" ")) {
    const last = lines.at(-1);
    if (last !== undefined && (last.length + word.length + 1) * 10 <= availableWidth) lines[lines.length - 1] = `${last} ${word}`;
    else lines.push(word);
  }
  return { lines, width: Math.max(...lines.map((line) => line.length * 10)), height: lines.length * 22 } as ReturnType<LineMeasurer>;
};

const label = (occurrence: string) => ({ occurrence, lines: ["?"], box: { x: 0, y: 0, width: 1, height: 1 } }) as never;
const seat = (texts: Record<string, string>, links: Record<string, [number, number][]>, cards: number[][] = []) => seatFramedLabels({
  labels: Object.keys(texts).map(label),
  texts: new Map(Object.entries(texts)),
  links: Object.entries(links).map(([occurrence, points]) => ({ occurrence, points: points.map(([x, y]) => ({ x, y })) })),
  cards: cards.map(([x, y, width, height]) => ({ x: x!, y: y!, width: width!, height: height! })),
  blockers: [], zones: [], measure, scale: 1,
});

describe("framed link labels", () => {
  it("centres one line on a free link", () => {
    const [placed] = seat({ a: "water level" }, { a: [[0, 100], [400, 100]] });
    expect(placed!.lines).toEqual(["water level"]);
    expect(placed!.box).toEqual({ x: 139, y: 86, width: 122, height: 28 });
  });

  it("slides along its link to stay one text line from a foreign link", () => {
    const [placed] = seat({ a: "feeds" }, { a: [[0, 100], [400, 100]], b: [[200, 0], [200, 300]] });
    const { x, width } = placed!.box;
    expect(Math.max(x - 200, 200 - x - width)).toBeGreaterThanOrEqual(FRAMED_LABEL_CLEARANCE);
    expect(placed!.onRoute).toBe(true);
  });

  it("moves aside on a short upright link without leaving it", () => {
    const [placed] = seat({ a: "opens" }, { a: [[100, 0], [100, 80]], b: [[130, 0], [130, 80]] });
    const { x, width } = placed!.box;
    expect(x).toBeLessThan(100);
    expect(x + width).toBeGreaterThan(100);
    expect(130 - x - width).toBeGreaterThanOrEqual(6);
  });

  it("takes a second line only when one line would cover a card", () => {
    const text = { a: "harvest of the day" };
    const link = { a: [[100, 200], [260, 200]] as [number, number][] };
    expect(seat(text, link)[0]!.lines).toHaveLength(1);
    expect(seat(text, link, [[0, 100, 100, 200], [260, 100, 100, 200]])[0]!.lines).toHaveLength(2);
  });
});
