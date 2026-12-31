// simple: the decided box. Type in the header (optional), marker top left, title centred, subtitle
// under it. Moderate rounding, one outline, no inner frame, no thick top band.
import { cardDisplayScale } from "../../displayScale.js";
import type { Card, CardPlan, Frame, NotationAdapter, PlanContext, Shape, Size, TextLine } from "../model.js";
import { textWidth, tightest, wrapText } from "../text.js";
import { plainLabel, plainStyle } from "./links.js";
import { isTable, measureRows, measureTable, rowsPlan, tablePlan } from "./rows.js";
import { BORDER, drawArrows, glyphShape, RAISED, rect, rule, SUBTLE, TEXT, TEXT_MUTED, titleOf, toneInk, typeGlyph } from "./shared.js";

const G = { width: 288, height: 162, radius: 14, stroke: 2.5, header: 42, marker: 28, inset: 12, title: 28, titleLine: 34, sub: 21, subLine: 27, lane: 220 } as const;
const FONT = "var(--st-font-sans, system-ui, sans-serif)";

function markerShape(card: Card, x: number, y: number, size: number): { readonly glyph?: Shape | undefined; readonly text?: TextLine } {
  const marker = card.marker;
  if (marker === undefined) return {};
  if (marker.kind === "icon") return { glyph: glyphShape(marker.name, x, y, size) };
  if (marker.kind === "archimate") return { glyph: typeGlyph(marker.name, x, y, size) };
  const value = marker.kind === "avatar" ? marker.initials : marker.value;
  if (marker.kind === "number") return { text: { slot: "marker", text: value, x: x + 2, y: y + size * 0.8, size: 22, weight: 700, fill: toneInk(card.tone) ?? TEXT_MUTED } };
  return {
    glyph: { tag: "circle", attrs: { cx: x + size / 2, cy: y + size / 2, r: size / 2, fill: SUBTLE, stroke: toneInk(card.tone) ?? BORDER, "stroke-width": 2 } },
    text: { slot: "marker", text: value, x: x + size / 2, y: y + size / 2 + size * 0.14, size: Math.round(size * 0.4), weight: 700, anchor: "middle", fill: TEXT },
  };
}

function surface(card: Card, box: Size): Shape {
  const tone = toneInk(card.tone);
  return rect(1.25, 1.25, box.width - 2.5, box.height - 2.5, {
    rx: G.radius, fill: tone === undefined ? RAISED : `color-mix(in srgb, ${tone} 14%, ${RAISED})`, stroke: BORDER, "stroke-width": G.stroke,
    "stroke-dasharray": card.proposed === true ? "8 6" : undefined,
  });
}

/** Lines of the box. It is 16:9 and grows when the text needs it: nothing is cut. */
function lines(card: Card, width: number, folded: boolean) {
  const banded = !!card.kicker;
  const kickerX = G.inset + (card.marker ? G.marker + 8 : 2);
  const kickers = banded ? wrapText(card.kicker!, "kicker", 18, width - kickerX - (folded ? 44 : G.inset)) : [];
  const top = banded ? G.header + (kickers.length - 1) * 23 : 0;
  const big = card.marker?.kind === "avatar" && !banded ? 44 : G.marker, right = folded ? 40 : G.inset;
  // Without a header, the first title line must clear the marker at the left (and the toggle at the right).
  const side = banded ? 14 : card.marker || folded ? Math.max(big + G.inset + 6, right + 6) : 14, wide = width - 28, subject = card.subtitle ?? card.body;
  let size: number = G.title, titles = wrapText(titleOf(card), "title", size, width - 2 * side);
  if (titles.length > 2 || titles.some((line) => textWidth(line, "title", size) > wide)) { size = 25; titles = wrapText(titleOf(card), "title", size, width - 2 * side); }
  const subs = subject === undefined ? [] : wrapText(subject, "body", G.sub, wide), footers = card.footer ? wrapText(card.footer, "footer", 19, wide) : [];
  const footer = footers.length ? 36 + (footers.length - 1) * 24 : 0;
  const total = titles.length * (size + 6) + (subs.length ? 5 + subs.length * G.subLine : 0);
  return { banded, top, big, size, titles, subs, footer, total, kickers, kickerX, footers, height: Math.max(G.height, top + total + footer + 20) };
}

/** Leaf and folded container. The header band exists only when the card has a type to show. */
function leaf(card: Card, box: Size, toggle: PlanContext["toggle"]): CardPlan {
  const { banded, top, big, size, titles, subs, footer, total, kickers, kickerX, footers } = lines(card, box.width, toggle !== undefined);
  const marker = markerShape(card, G.inset, banded ? (G.header - big) / 2 : G.inset, big);
  const out: TextLine[] = marker.text ? [marker.text] : [];
  kickers.forEach((text, i) => out.push({ slot: "kicker", text, x: kickerX, y: G.header / 2 + 6.5 + i * 23, size: 18, weight: 600, fill: TEXT_MUTED }));
  const lineHeight = size + 6;
  let y = top + (box.height - top - footer - total) / 2;
  titles.forEach((line, index) => out.push({ slot: "title", text: line, x: box.width / 2, y: y + index * lineHeight + size * 0.86 + 2, size, weight: 650, anchor: "middle", fill: TEXT }));
  y += titles.length * lineHeight + 5;
  subs.forEach((line, index) => out.push({ slot: "subtitle", text: line, x: box.width / 2, y: y + index * G.subLine + G.sub * 0.9, size: G.sub, weight: 400, anchor: "middle", fill: TEXT_MUTED }));
  footers.forEach((text, i) => out.push({ slot: "footer", text, x: box.width / 2, y: box.height - footer + 23 + i * 24, size: 19, weight: 600, anchor: "middle", fill: TEXT }));
  return {
    ...box, shapes: [surface(card, box)], glyph: marker.glyph, text: out,
    rules: [...(banded ? [rule(G.inset, top, box.width - G.inset, top)] : []), ...(footer ? [rule(G.inset, box.height - footer, box.width - G.inset, box.height - footer)] : [])],
    toggle: toggle && { x: box.width - 37, y: 5, size: 32, kind: "button" }, outline: "rect", font: FONT,
  };
}

const headDown = (card: Card) => (card.kicker ? G.header - 16 : 0);
/** Header text of a lane: title, then subtitle, in the column at its left. */
function sideText(card: Card) {
  const titles = wrapText(card.title, "title", 26, G.lane - 24), subs = card.subtitle ? wrapText(card.subtitle, "body", 20, G.lane - 24) : [];
  return { titles, subs, total: titles.length * 32 + (subs.length ? 3 + subs.length * 25 : 0) };
}
function frame(card: Card, side: PlanContext["headerSide"]): Frame {
  if (side === "left") return { top: 0, right: 0, bottom: 0, left: G.lane, least: 56 + sideText(card).total + 14 };
  // Without a type, the title shares its line with the marker and the fold sign.
  const title = tightest(card.title, "title", 26) + 2 * (card.kicker ? 16 : 58), type = card.kicker ? tightest(card.kicker, "body", 18) * 1.06 + G.inset + G.marker + 8 + 50 : 0;
  return { top: (card.subtitle ? 77 : 55) + headDown(card), right: 0, bottom: card.footer ? 36 : 0, left: 0, least: Math.ceil(Math.max(title, type, tightest(card.subtitle ?? "", "body", 20) + 2 * 16)) };
}
function open(card: Card, box: Size, side: PlanContext["headerSide"], toggle: PlanContext["toggle"]): CardPlan {
  const shell = rect(1, 1, box.width - 2, box.height - 2, { rx: G.radius, fill: card.pins?.depth === 1 ? SUBTLE : RAISED, stroke: BORDER, "stroke-width": 2 });
  const out: TextLine[] = [];
  if (side === "left") {
    const w = G.lane;
    const marker = markerShape(card, G.inset, G.inset, 36);
    const { titles, subs, total } = sideText(card);
    let y = Math.max(56, (box.height - total) / 2);
    if (card.marker?.kind === "archimate" && card.kicker) {
      out.push({ slot: "kicker", text: card.kicker, x: 12, y: 67, size: 16, fill: TEXT_MUTED });
      y = Math.max(y, 65);
    }
    titles.forEach((line, index) => out.push({ slot: "title", text: line, x: w / 2, y: y + index * 32 + 24, size: 26, weight: 650, anchor: "middle", fill: TEXT }));
    y += titles.length * 32;
    subs.forEach((line, index) => out.push({ slot: "subtitle", text: line, x: w / 2, y: y + 22 + index * 25, size: 20, weight: 400, anchor: "middle", fill: TEXT_MUTED }));
    return {
      ...box, shapes: [shell], glyph: marker.glyph, text: [...(marker.text ? [marker.text] : []), ...out], rules: [rule(w, 12, w, box.height - 12)],
      toggle: toggle && { x: w - 38, y: 8, size: 32, kind: "button" }, outline: "rect", font: FONT,
    };
  }
  const banded = card.kicker !== undefined && card.kicker !== "";
  const marker = banded ? markerShape(card, G.inset, (G.header - G.marker) / 2, G.marker) : markerShape(card, G.inset, 9, 34);
  if (banded) out.push({ slot: "kicker", text: card.kicker!, x: G.inset + (card.marker ? G.marker + 8 : 2), y: G.header / 2 + 6.5, size: 18, weight: 600, fill: TEXT_MUTED });
  // Same anatomy as a card: the type on the first line, the title under it.
  const down = headDown(card);
  out.push({ slot: "title", text: card.title, x: box.width / 2, y: 38 + down, size: 26, weight: 650, anchor: "middle", fill: TEXT });
  if (card.subtitle) out.push({ slot: "subtitle", text: card.subtitle, x: box.width / 2, y: 64 + down, size: 20, weight: 400, anchor: "middle", fill: TEXT_MUTED });
  if (card.footer) out.push({ slot: "footer", text: card.footer, x: box.width / 2, y: box.height - 13, size: 19, weight: 600, anchor: "middle", fill: TEXT });
  const at = (card.subtitle ? 76 : 54) + down;
  return {
    ...box, shapes: [shell], glyph: marker.glyph, text: [...(marker.text ? [marker.text] : []), ...out], rules: [rule(G.inset, at, box.width - G.inset, at), ...(card.footer ? [rule(G.inset, box.height - 36, box.width - G.inset, box.height - 36)] : [])],
    toggle: toggle && { x: box.width - 42, y: banded ? 5 : 10, size: 32, kind: "button" }, outline: "rect", font: FONT,
  };
}

function measureLeaf(card: Card, folded: boolean): Size {
  return { width: G.width, height: lines(card, G.width, folded).height };
}

export const simple: NotationAdapter = {
  defaultGatewayTitle: true,
  id: "simple", gap: 18, maxDisplayScale: cardDisplayScale(G.width, G.height, G.title),
  measure: (card, folded) => (card.pins?.size as Size | undefined) ?? (card.pins?.band === true && !folded ? { width: G.width, height: 92, elastic: true } : undefined) ?? (isTable(card) ? measureTable(card, folded) : card.rows && !folded ? measureRows(card) : measureLeaf(card, folded)),
  frame,
  plan: (card, box, { headerSide, toggle, phone }) =>
    (isTable(card) ? tablePlan(card, toggle, phone ? box : undefined) : card.rows && !toggle ? rowsPlan(card, box, { ink: TEXT, muted: TEXT_MUTED, rule: BORDER, font: FONT, inset: 0, shell: (size) => [surface(card, size)] })
      : card.container === true && toggle?.collapsed !== true ? open(card, box, headerSide, toggle) : leaf(card, box, card.container === true ? toggle : undefined)),
  arrows: (links) => drawArrows(links, ({ link }) => plainStyle(link)),
  label: plainLabel,
};
