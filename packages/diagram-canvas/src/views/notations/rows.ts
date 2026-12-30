// The `rows` slot of the card: class compartments, and the validated erd@1 table of the engine.
import { cardLineMeasurer } from "../../presentation/diagramCardModel.js";
import { ERD_CARD_GEOMETRY, measureErdCard, renderErdCardSvg, type ErdCard } from "../../presentation/erd.js";
import type { Card, CardPlan, PlanContext, Shape, Size, TextLine } from "../model.js";
import { cardMeasure, wrapText } from "../text.js";
import { parseShapes, rule, typeGlyph } from "./shared.js";

const G = { width: 300, line: 29, size: 21, pad: 14, title: 27, kicker: 18, head: 62, headKicker: 84, gap: 9 } as const;
const label = (row: NonNullable<Card["rows"]>[number]) => (row.type ? `${row.name} : ${row.type}` : row.name);
const sections = (card: Card) => { const names = [...new Set((card.rows ?? []).map((row) => row.section ?? ""))]; return names.map((name) => (card.rows ?? []).filter((row) => (row.section ?? "") === name)); };
// Leave room for the notation's corner glyph and the Atlas accent. Measure
// and paint the same wrapped lines so a long field never widens the class.
function compartments(card: Card, width: number) {
  const headerWidth = width - 100;
  const kickers = card.kicker ? wrapText(card.kicker, "kicker", G.kicker, headerWidth) : [];
  const titles = wrapText(card.title, "title", G.title, headerWidth);
  const head = (card.kicker ? G.headKicker : G.head) + G.line * (titles.length - 1 + Math.max(0, kickers.length - 1));
  const blocks = sections(card).map(rows => rows.flatMap(row => wrapText(label(row), "body", G.size, width - 2 * G.pad - 10)));
  return { head, kickers, titles, blocks };
}

export function measureRows(card: Card): Size {
  const { head, blocks } = compartments(card, G.width);
  return { width: G.width, height: head + blocks.reduce((sum, rows) => sum + rows.length * G.line + 2 * G.gap, 0) };
}
export interface RowPaint { readonly shell: (box: Size) => readonly Shape[]; readonly ink: string; readonly muted: string; readonly rule: string; readonly font: string; readonly inset: number; readonly marker?: ((x: number, y: number, size: number) => Shape | undefined) | undefined }
/** Header, then one block of rows per compartment. The notation only gives its shell and its inks. */
export function rowsPlan(card: Card, box: Size, paint: RowPaint): CardPlan {
  const cx = paint.inset + (box.width - paint.inset) / 2;
  const { head, kickers, titles, blocks } = compartments(card, box.width);
  const text: TextLine[] = [], rules: Shape[] = [];
  kickers.forEach((line, i) => text.push({ slot: "kicker", text: line, x: cx, y: 30 + i * G.line, size: G.kicker, weight: 400, anchor: "middle", fill: paint.muted }));
  const first = card.kicker ? 64 + (kickers.length - 1) * G.line : 41;
  titles.forEach((line, i) => text.push({ slot: "title", text: line, x: cx, y: first + i * G.line, size: G.title, weight: 700, anchor: "middle", fill: paint.ink }));
  let y = head;
  for (const rows of blocks) {
    rules.push(rule(paint.inset, y, box.width, y, paint.rule));
    rows.forEach((line, i) => text.push({ slot: "row", text: line, x: paint.inset + G.pad, y: y + G.gap + i * G.line + G.size, size: G.size, weight: 400, fill: paint.ink }));
    y += rows.length * G.line + 2 * G.gap;
  }
  const glyph = card.marker?.kind === "archimate" ? typeGlyph(card.marker.name, box.width - 38, 10, 28, paint.ink) : undefined;
  return { ...box, shapes: paint.shell(box), glyph, text, rules, outline: "rect", font: paint.font };
}

// Same line measurer as the live component of the engine.
const lines = cardLineMeasurer(cardMeasure);
function erd(card: Card, folded: boolean, width?: number): ErdCard {
  const table = measureErdCard(card.pins!.document as never, card.pins!.entity as never, folded, lines, width, { sourceOrder: true });
  // In a view the rows determine the height. The scene grid's unused
  // 16:9 capacity would otherwise leave a blank band under short tables.
  const { rowHeight, bottomInset } = ERD_CARD_GEOMETRY;
  return { ...table, height: table.headerHeight + Math.max(1, table.rows.length) * rowHeight + bottomInset };
}
export const isTable = (card: Card) => card.type === "entity" && card.pins?.document !== undefined;
export const measureTable = (card: Card, folded: boolean): Size => { const { width, height } = erd(card, folded); return { width, height }; };
/** erd@1, unchanged: the engine paints the table, the plan only carries its shapes. */
export function tablePlan(card: Card, toggle: PlanContext["toggle"], size?: Size): CardPlan {
  const drawn = { ...erd(card, toggle?.collapsed === true, size?.width), ...size };
  const format = card.pins?.fieldCount as ((count: number) => string) | undefined;
  const localize = (s: Shape): Shape => {
    if (s.attrs["data-erd-field-count"] !== undefined && format) return { ...s, content: format(drawn.fieldCount) };
    return s.children ? { ...s, children: s.children.map(localize) } : s;
  };
  const shapes = parseShapes(renderErdCardSvg(drawn, { live: true })).map(localize);
  return { width: drawn.width, height: drawn.height, shapes, text: [], rules: [], outline: "rect", toggle: toggle && { x: drawn.width - 34, y: 2, size: 32, kind: "button" } };
}
