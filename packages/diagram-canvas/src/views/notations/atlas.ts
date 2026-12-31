// atlas: the engine's own card and zone geometry, returned as a plan. No value is redefined here.
import { DEFAULT_MAX_DISPLAY_SCALE } from "../../displayScale.js";
import { STEP } from "../stepTypes.js";
import { anatomyCardGeometry, anatomyZoneGeometry, layoutCard, layoutZone, zoneCollapsedCardProps, type DiagramCardProps, type DiagramZoneProps, type LaidOutLine } from "../../presentation/diagramCardModel.js";
import { getDiagramGlyph } from "../../presentation/registry.js";
import { plainLabel, plainStyle } from "./links.js";
import { resolveDirectDiagramTone, type DiagramTonePaint } from "../../presentation/categoryTone.js";
import type { Card, CardPlan, NotationAdapter, PlanContext, Shape, Size, TextLine } from "../model.js";
import { cardMeasure, textWidth, tightest, wrapText } from "../text.js";
import { isTable, measureRows, measureTable, rowsPlan, tablePlan, type RowPaint } from "./rows.js";
import { avatarShape, drawArrows, glyphShape, rect, rule, titleOf, toneInk, typeGlyph } from "./shared.js";

const token = (family: "Card" | "Zone", name: string, semantic: string) => `var(--st-component-diagram${family}-${name}, var(--st-semantic-${semantic}))`;
const FONT = "var(--st-font-sans, system-ui, sans-serif)";

const lines = (slot: TextLine["slot"], source: readonly LaidOutLine[], fill: string, dx = 0, dy = 0): TextLine[] => source.map((line) => ({
  slot, text: line.text, x: line.x - dx, y: line.baseline - dy, size: line.size, weight: line.weight, fill,
  anchor: line.anchor === "middle" ? "middle" : "start", ...(slot === "kicker" ? { spacing: "0.04em", upper: true } : {}),
}));

const pin = <T>(card: Card, key: string): T | undefined => card.pins?.[key] as T | undefined;
const defined = <T extends object>(values: T): T => Object.fromEntries(Object.entries(values).filter(([, value]) => value !== undefined)) as T;
const participantIcon = new Map([
  ["actor", "user"], ["person", "user"], ["service", "api"], ["store", "postgres"], ["external", "web"], ["component", "base"],
]);

/** The author's values of a card, as the engine reads them. */
function text(card: Card) {
  const participantKind = pin<string>(card, "participantKind");
  const icon = card.marker?.kind === "archimate" ? "base" : card.marker?.kind === "icon" ? card.marker.name
    : participantKind !== undefined && !card.marker ? participantIcon.get(participantKind) ?? "none"
      : card.authored && !card.marker ? "none" : undefined;
  return defined({
    entityId: card.id, kicker: card.kicker, title: card.title, footer: card.footer, icon, iconGlyph: icon === undefined ? undefined : getDiagramGlyph(icon),
    tone: card.tone, tonePaint: pin(card, "tonePaint"), proposed: card.proposed, anatomy: pin(card, "anatomy"), align: pin(card, "align"),
    titlePriority: pin(card, "titlePriority"), legacyFooterCaption: pin(card, "legacyFooterCaption"), completeText: pin(card, "completeText"),
  });
}
function leafProps(card: Card, box: Size | undefined): DiagramCardProps {
  const body = [card.subtitle, card.body, card.detail].filter((line): line is string => line !== undefined && line !== "");
  return defined({
    ...text(card), body, detailCount: card.detail ? 1 : undefined, surfaceTint: pin(card, "surfaceTint"), preferAtomic: pin(card, "preferAtomic"),
    autoSize: true, ...(box === undefined ? {} : { height: box.height, ...(pin(card, "fixed") === false ? {} : { fixedSize: { width: box.width, height: box.height } }) }),
  }) as unknown as DiagramCardProps;
}
function zoneProps(card: Card, box: Size | undefined, collapsed: boolean, label: string | undefined): DiagramZoneProps {
  return defined({
    ...text(card), subtitle: card.subtitle, description: [card.body, card.detail].filter(Boolean).join("\n") || undefined,
    depth: pin(card, "depth"), depthParityStart: pin(card, "depthParityStart"), containerPadding: pin(card, "containerPadding"),
    collapsed, toggleLabel: label, autoSize: pin(card, "fixed") === false,
    ...(box === undefined ? {} : { height: box.height, ...(collapsed ? { foldedWidth: box.width } : { width: box.width }) }),
  }) as unknown as DiagramZoneProps;
}

const toneOf = (props: { readonly tone?: string; readonly tonePaint?: unknown }) =>
  (props.tonePaint as DiagramTonePaint | undefined) ?? resolveDirectDiagramTone(props.tone);

function atlasGlyph(marker: Card["marker"], fallback: string, x: number, y: number, size: number): Shape | undefined {
  return marker?.kind === "archimate" ? typeGlyph(marker.name, x, y, size) : glyphShape(fallback, x, y, size);
}

/** A leaf, or a folded container: the same box, with a toggle in the second case only. */
function cardPlan(props: DiagramCardProps, marker?: Card["marker"], tone1?: string): CardPlan {
  const layout = layoutCard(props, cardMeasure);
  const g = { ...anatomyCardGeometry(layout.anatomyFallback ?? props.anatomy), ...layout.box };
  const tone = toneOf(props);
  const surface = props.surfaceTint === true && props.surface === undefined && tone?.zoneSurface !== undefined ? tone.zoneSurface
    : props.surface === undefined ? token("Card", "surface", "surface-raised")
      : token("Zone", props.surface, `surface-${props.surface === "surface1" ? "raised" : "subtle"}`);
  const ink = token("Card", "text", "text-primary"), muted = token("Card", "secondaryText", "text-secondary");
  return {
    ...layout.box,
    shapes: [
      rect(1, 1, g.width - 2, g.height - 2, { fill: surface, stroke: tone?.border ?? token("Card", "border", "border-strong"), "stroke-width": g.borderWidth, "stroke-dasharray": props.proposed === true ? "var(--st-component-diagramCard-proposedDashArray, 4 5)" : undefined }),
      rect(0, 0, g.accentWidth, g.height, { fill: tone?.accent ?? token("Card", "border", "border-strong") }),
    ],
    glyph: layout.iconBox && (marker?.kind === "avatar" ? avatarShape(marker.initials, layout.iconBox.x, layout.iconBox.y, layout.iconBox.size, toneInk(tone1))
      : atlasGlyph(marker, layout.icon.name, layout.iconBox.x, layout.iconBox.y, layout.iconBox.size)),
    text: [
      ...lines("kicker", layout.kicker, muted), ...lines("title", layout.title, ink),
      ...lines("body", layout.body.filter((line) => !line.secondary), ink), ...lines("detail", layout.body.filter((line) => line.secondary), muted),
      ...lines("footer", layout.footerLines, ink),
    ],
    rules: layout.ruleY === undefined ? [] : [rule(layout.ruleX1, layout.ruleY, layout.ruleX2, layout.ruleY, token("Card", "rule", "border-subtle"))],
    toggle: layout.toggleBox && props.toggle ? { ...layout.toggleBox, kind: "button" } : undefined,
    outline: "rect", font: FONT, clip: props.toggle === undefined,
  };
}

function openPlan(card: Card, box: Size, label: string | undefined): CardPlan {
  const props = zoneProps(card, box, false, label);
  const g = anatomyZoneGeometry(props.anatomy);
  const layout = layoutZone(props, cardMeasure, []);
  const { x, y, width, height } = layout.box;
  const header = layout.header!;
  const tone = toneOf(props);
  const resting = props.depth === undefined && props.depthParityStart === undefined ? token("Zone", "surface", "surface-raised")
    : token("Zone", layout.surface ?? "surface1", `surface-${(layout.surface ?? "surface1") === "surface1" ? "raised" : "subtle"}`);
  const ink = token("Zone", "text", "text-primary"), muted = token("Zone", "secondaryText", "text-secondary"), line = token("Zone", "rule", "border-subtle");
  const across = (at: number): Shape => rule(g.ruleInsetStart, at - y, width - g.ruleInsetEnd, at - y, line);
  return {
    width, height,
    shapes: [rect(0, 0, width, height, { rx: g.radius, fill: tone?.zoneSurface ?? resting, stroke: tone?.zoneBorder ?? token("Zone", "border", "border-strong"), "stroke-width": g.borderWidth, "stroke-dasharray": props.proposed === true ? "var(--st-component-diagramZone-proposedDashArray, 4 5)" : undefined })],
    glyph: header.iconBox && atlasGlyph(card.marker, layout.icon.name, header.iconBox.x - x, header.iconBox.y - y, header.iconBox.size),
    text: [
      ...lines("kicker", header.kicker, muted, x, y), ...lines("title", header.title, ink, x, y), ...lines("subtitle", header.subtitle, ink, x, y),
      ...lines("body", header.description, ink, x, y), ...lines("footer", header.footer, ink, x, y),
    ],
    rules: [across(header.ruleY), ...(header.footerRuleY === undefined ? [] : [across(header.footerRuleY)])],
    toggle: header.toggleBox && label !== undefined ? { x: header.toggleBox.x - x, y: header.toggleBox.y - y, size: header.toggleBox.size, kind: "button" } : undefined,
    outline: "rect", font: FONT,
  };
}

/** Steps of a process: the new task box of atlas. Same surface, border, accent and icon; 16:9, title centred. */

const TASK = { width: 288, height: 162, icon: 38, title: 28, line: 34, sub: 21, subLine: 27, foot: 34 } as const;
/** Lines of a step: the box grows with them, no text is ever cut. */
function stepText(card: Card, w: number, folded: boolean, phone?: true) {
  const left = anatomyCardGeometry("v2").accentWidth, wide = w - left - 28;
  const foot = card.footer ? TASK.foot : 0, head = card.kicker || folded || card.marker?.kind === "number" ? 46 : card.marker ? 30 : 0, subject = card.subtitle ?? card.body;
  let size: number = TASK.title, titles = wrapText(titleOf(card), "title", size, wide);
  if (titles.length > (subject ? 2 : 3)) { size = 25; titles = wrapText(titleOf(card), "title", size, wide); }
  const subs = subject ? wrapText(subject, "body", TASK.sub, wide) : [], lh = size + 6;
  const body = phone && card.subtitle && card.body ? wrapText(card.body, "body", TASK.sub, wide) : [];
  const detail = phone && card.detail ? wrapText(card.detail, "body", TASK.sub, wide) : [];
  const total = titles.length * lh + (subs.length + body.length + detail.length) * TASK.subLine +
    [subs, body, detail].filter(lines => lines.length > 0).length * 4;
  // A first line that reaches the icon starts under it.
  const top = (card.marker?.kind === "icon" || card.marker?.kind === "archimate") &&
    textWidth(titles[0]!, "title", size) > w - left - 2 * (TASK.icon + 18) ? TASK.icon + 12 : head - 4;
  return { left, foot, head, top, size, titles, subs, body, detail, lh, total, height: Math.max(TASK.height, top + total + 14 + foot) };
}
function stepPlan(card: Card, box: Size, toggle: PlanContext["toggle"], phone?: true): CardPlan {
  const g = anatomyCardGeometry("v2");
  const tone = toneOf(text(card) as never);
  const ink = token("Card", "text", "text-primary"), muted = token("Card", "secondaryText", "text-secondary"), line = token("Card", "rule", "border-subtle");
  const border = tone?.border ?? token("Card", "border", "border-strong");
  const { width: w, height: h } = box, { left, foot, head, top, size, titles, subs, body, detail, lh, total } = stepText(card, w, toggle !== undefined, phone), cx = left + (w - left) / 2;
  const icon = card.marker?.kind === "icon" || card.marker?.kind === "archimate" ? card.marker.name : undefined;
  const out: TextLine[] = [];
  if (card.kicker) out.push({ slot: "kicker", text: card.kicker, x: left + (icon ? 56 : 12), y: 34, size: 18, weight: 400, fill: muted, spacing: "0.04em", upper: true });
  if (card.marker?.kind === "number" || card.marker?.kind === "avatar") out.push({ slot: "marker", text: card.marker.kind === "number" ? card.marker.value : card.marker.initials, x: left + 14, y: 36, size: 24, weight: 700, fill: muted });
  let y = Math.max(top, head / 2 + (h - foot - total) / 2);
  titles.forEach((value, i) => out.push({ slot: "title", text: value, x: cx, y: y + i * lh + size * 0.88 + 2, size, weight: 700, anchor: "middle", fill: ink }));
  y += titles.length * lh;
  for (const [slot, lines] of [["subtitle", subs], ["body", body], ["detail", detail]] as const) {
    if (!lines.length) continue;
    y += 4;
    lines.forEach((value, i) => out.push({ slot, text: value, x: cx, y: y + i * TASK.subLine + TASK.sub * 0.9, size: TASK.sub, weight: 400, anchor: "middle", fill: muted }));
    y += lines.length * TASK.subLine;
  }
  if (card.footer) out.push({ slot: "footer", text: card.footer, x: cx, y: h - 11, size: 20, weight: 700, anchor: "middle", fill: ink });
  return {
    ...box,
    shapes: [
      rect(1, 1, w - 2, h - 2, { fill: tone?.zoneSurface ?? token("Card", "surface", "surface-raised"), stroke: border, "stroke-width": g.borderWidth, "stroke-dasharray": card.proposed === true ? "var(--st-component-diagramCard-proposedDashArray, 4 5)" : undefined }),
      rect(0, 0, left, h, { fill: tone?.accent ?? token("Card", "border", "border-strong") }),
    ],
    glyph: icon === undefined ? undefined : atlasGlyph(card.marker, icon, left + 10, 10, TASK.icon), text: out,
    rules: foot ? [rule(left + 12, h - foot, w - 12, h - foot, line)] : [],
    toggle: toggle && { x: w - 36, y: 6, size: 32, kind: "button" }, outline: "rect", font: FONT,
  };
}

/** Class compartments in the atlas shell. */
const classPaint = (card: Card): RowPaint => {
  const g = anatomyCardGeometry("v2"), tone = toneOf(text(card) as never);
  return {
    ink: token("Card", "text", "text-primary"), muted: token("Card", "secondaryText", "text-secondary"), rule: token("Card", "border", "border-strong"), font: FONT, inset: g.accentWidth,
    shell: (box) => [
      rect(1, 1, box.width - 2, box.height - 2, { fill: tone?.zoneSurface ?? token("Card", "surface", "surface-raised"), stroke: tone?.border ?? token("Card", "border", "border-strong"), "stroke-width": g.borderWidth }),
      rect(0, 0, g.accentWidth, box.height, { fill: tone?.accent ?? token("Card", "border", "border-strong") }),
    ],
  };
};

const LANE = 208;
/** Header text of a lane, and the shortest lane that shows all of it. */
function sideText(card: Card) {
  const g = anatomyZoneGeometry("v2");
  const ink = token("Zone", "text", "text-primary"), muted = token("Zone", "secondaryText", "text-secondary");
  const left = g.headerInset, width = LANE - 2 * left, size = 27;
  const title = wrapText(card.title, "title", size, width);
  let y = 10 + g.iconSize + 8;
  const out: TextLine[] = [];
  if (card.kicker) { out.push({ slot: "kicker", text: card.kicker, x: left, y: y + 18, size: 20, weight: 400, fill: muted, spacing: "0.04em", upper: true }); y += 26; }
  title.forEach((line, index) => out.push({ slot: "title", text: line, x: left, y: y + size + index * 34, size, weight: 700, fill: ink }));
  y += title.length * 34;
  if (card.subtitle) wrapText(card.subtitle, "body", 22, width).forEach((line, index) => out.push({ slot: "subtitle", text: line, x: left, y: y + 26 + index * 28, size: 22, weight: 400, fill: ink }));
  return { out, height: out.at(-1)!.y + 18 };
}
/** A lane or a pool: the zone anatomy with its header in a left column, so links enter from above. */
function sidePlan(card: Card, box: Size, label: string | undefined): CardPlan {
  const g = anatomyZoneGeometry("v2");
  return {
    ...box,
    shapes: [rect(0, 0, box.width, box.height, { fill: token("Zone", "surface", "surface-raised"), stroke: token("Zone", "border", "border-strong"), "stroke-width": g.borderWidth })],
    glyph: atlasGlyph(card.marker, card.marker?.kind === "icon" ? card.marker.name : "cluster", g.headerInset, 10, g.iconSize),
    text: sideText(card).out,
    rules: [rule(LANE, g.ruleInsetEnd, LANE, box.height - g.ruleInsetEnd, token("Zone", "rule", "border-subtle"))],
    toggle: label === undefined ? undefined : { x: LANE - g.toggleInset - g.toggleBoxSize, y: g.toggleTopInset, size: g.toggleBoxSize, kind: "button" },
    outline: "rect", font: FONT,
  };
}

/** STRIP_TEXT: where the title starts, under the fold sign and the icon. */
const STRIP = 66, STRIP_TEXT = 100, STRIP_FOOT = 16;
/** The other header on the table (question Q1): a narrow band, title turned a quarter. */
function stripPlan(card: Card, box: Size, label: string | undefined): CardPlan {
  const g = anatomyZoneGeometry("v2"), size = 27, room = box.height - STRIP_TEXT - STRIP_FOOT;
  const title = wrapText(card.title, "title", size, room), cy = STRIP_TEXT + room / 2;
  return {
    ...box,
    shapes: [
      rect(0, 0, box.width, box.height, { fill: token("Zone", "surface", "surface-raised"), stroke: token("Zone", "border", "border-strong"), "stroke-width": g.borderWidth }),
      rect(0.75, 0.75, STRIP - 0.75, box.height - 1.5, { fill: "var(--st-semantic-surface-subtle, #f8fafc)" }),
    ],
    glyph: atlasGlyph(card.marker, card.marker?.kind === "icon" ? card.marker.name : "cluster", STRIP / 2 - 19, 44, 38),
    text: title.map((text, i): TextLine => ({ slot: "title", text, x: STRIP / 2 + 9 + (i - (title.length - 1) / 2) * 30, y: cy, size, weight: 700, anchor: "middle", fill: token("Zone", "text", "text-primary"), rotate: -90 })),
    rules: [rule(STRIP, 0, STRIP, box.height, token("Zone", "border", "border-strong"))],
    toggle: label === undefined ? undefined : { x: STRIP / 2 - 16, y: 6, size: 32, kind: "button" },
    outline: "rect", font: FONT,
  };
}

/** View cards use the compact anatomy and show all their text; an engine scene keeps the choices of its author. */
const own = (card: Card): Card => (pin(card, "native") === true ? card : { ...card, pins: { completeText: true, anatomy: "v2", ...card.pins } });

function sizeScene(cards: readonly Card[]): ReadonlyMap<string, Card> {
  const leaves = cards.filter(card => !card.container && !card.authored && !card.junctionFor && !card.rows &&
    !isTable(card) && card.pins?.size === undefined && card.pins?.anatomy === undefined &&
    card.pins?.fixed === undefined && card.pins?.band !== true && card.pins?.native !== true &&
    (card.pins?.plain === true || !STEP.has(card.type)));
  const compact = anatomyCardGeometry("v2");
  const original = leaves.map(own);
  const layouts = original.map(card => layoutCard(leafProps(card, undefined), cardMeasure));
  if (layouts.every(({ box, diagnostics }) => box.width === compact.width && box.height === compact.height &&
    !diagnostics.some(diagnostic => diagnostic.code === "card-overflow"))) return new Map();
  const geometry = anatomyCardGeometry("v1");
  const full = original.map(card => ({ ...card, pins: { ...card.pins, anatomy: "v1" } }));
  const height = full.reduce<number>((max, card) => pin(card, "completeText") === true
    ? Math.max(max, layoutCard(leafProps(card, undefined), cardMeasure).box.height)
    : max, geometry.height);
  const size = { width: geometry.width, height };
  return new Map(full.map(card => [card.id, { ...card, pins: { ...card.pins, size } }]));
}

const atlasAdapter: NotationAdapter = {
  defaultGatewayTitle: true,
  id: "atlas", gap: 18, maxDisplayScale: DEFAULT_MAX_DISPLAY_SCALE,
  measure(card, folded, phone) {
    if (card.junctionFor) return { width: 12, height: 12 };
    if (card.pins?.size) return card.pins.size as Size;
    if (card.pins?.band === true && !folded) return { width: 352, height: 92, elastic: true };
    if (isTable(card)) return measureTable(card, folded);
    if (card.rows && !folded) return measureRows(card);
    if (STEP.has(card.type) && card.pins?.plain !== true) return { width: TASK.width, height: stepText(card, TASK.width, folded, phone).height };
    // A component keeps the engine card; it grows with its text and never cuts a word.
    if (!folded) return layoutCard(leafProps(own(card), undefined), cardMeasure).box;
    const closed = layoutCard(zoneCollapsedCardProps({ ...zoneProps(own(card), undefined, true, card.title), autoSize: true }), cardMeasure);
    return { width: closed.box.width, height: closed.box.height };
  },
  frame(card, side) {
    if (side === "left") return card.pins?.strip === true
      ? { top: 0, right: 0, bottom: 0, left: STRIP, least: STRIP_TEXT + tightest(card.title, "title", 27, 2) + STRIP_FOOT } : { top: 0, right: 0, bottom: 0, left: LANE, least: sideText(card).height };
    // The title stays on one line; what is under it may wrap past 480.
    const g = anatomyZoneGeometry("v2"), under = [card.subtitle, card.body, card.detail].map((line) => Math.min(480, tightest(line ?? "", "body", g.subtitle.size) + 2 * g.headerInset));
    const least = Math.max(tightest(card.title, "title", g.title.size) + g.headerTextInset + 2, tightest((card.kicker ?? "").toUpperCase(), "kicker", g.kicker.size) * 1.1 + g.headerTextInset, ...under);
    const layout = layoutZone(zoneProps(own(card), { width: least, height: 600 }, false, card.title), cardMeasure, []), header = layout.header!;
    // The footer of an open container takes its own room, under the cards it holds.
    return { top: Math.ceil(header.ruleY + 1), right: 0, bottom: header.footerRuleY === undefined ? 0 : Math.ceil(layout.box.y + layout.box.height - header.footerRuleY), left: 0, least };
  },
  plan(card, box, { headerSide, toggle, phone }: PlanContext) {
    const whole = own(card);
    if (card.junctionFor) return { ...box, outline: "ellipse", rules: [], text: [],
      shapes: [{ tag: "circle", attrs: { cx: 6, cy: 6, r: 6, fill: token("Card", "text", "text-primary") } }] };
    if (card.authored && card.type === "container" && !toggle) return openPlan(whole, box, undefined);
    if (isTable(card)) return tablePlan(card, toggle, phone ? box : undefined);
    if (card.rows && toggle === undefined) return rowsPlan(card, box, classPaint(card));
    if (pin(card, "native") !== true && card.pins?.plain !== true && STEP.has(card.type) && (card.container !== true || toggle?.collapsed === true)) return stepPlan(card, box, toggle, phone);
    if (card.container !== true) {
      const plan = cardPlan(leafProps(whole, box), card.marker, card.tone);
      // With no other content, centre a retained title on the actual card.
      // An implicit icon slot must not shift the text to the right.
      if (card.authored && !plan.glyph && card.pins?.align === "center" && plan.text.length &&
          plan.text.every(line => line.slot === "title")) {
        const first = plan.text[0]!, last = plan.text.at(-1)!;
        const dy = (box.height - first.y - last.y) / 2 + first.size * 0.34;
        return { ...plan, text: plan.text.map(line => ({ ...line, anchor: "middle", x: box.width / 2, y: line.y + dy })) };
      }
      return plan;
    }
    if (toggle?.collapsed === true) return cardPlan(zoneCollapsedCardProps(zoneProps(whole, box, true, toggle.label)),
      card.marker?.kind === "archimate" ? card.marker : undefined);
    return headerSide === "left" ? (card.pins?.strip === true ? stripPlan : sidePlan)(whole, box, toggle?.label) : openPlan(whole, box, toggle?.label);
  },
  arrows: (links) => drawArrows(links, ({ link }) => plainStyle(link)),
  label: plainLabel,
};

export const atlas: NotationAdapter = { ...atlasAdapter, sizeScene };
