// archimate: the engine's Sparx geometry, returned as a plan. No value is redefined here.
import { ARCHIMATE_CARD, ARCHIMATE_MAX_DISPLAY_SCALE } from "../../layout/archimateGeometry.js";
import { archimateFoldSide, CARD_GEOMETRY, foldToggleBox } from "../../presentation/diagramCardModel.js";
import { archimateLayerPaint, archimateToken, archimateVisualOf } from "../../presentation/archimate.js";
import { archimateHeadsByOwner, archimateRelationOf, ARCHIMATE_SPARX_GEOMETRY as g, layoutCardText, layoutZoneText, renderArchimateHeadLayer, renderArchimateShaftsByOccurrence, silhouette, type ArchimateSparxNodeInput } from "../../presentation/archimate-sparx.js";
import { archimateSparxIconPath } from "../../presentation/archimate-symbols.js";
import { LINK_STROKE } from "../../presentation/connectorStyle.js";
import type { ArrowPlan, Card, CardPlan, Link, NotationAdapter, PlanContext, Shape, Size, TextLine } from "../model.js";
import { cardMeasure, textWidth, tightest, wrapText } from "../text.js";
import { isTable, measureTable, tablePlan, measureRows, rowsPlan } from "./rows.js";
import { plainLabel, plainStyle } from "./links.js";
import { drawArrows, parseShapes, path, rect, rule, typeGlyph } from "./shared.js";

const FONT = "var(--st-component-diagramArchimate-fontFamily, var(--st-font-sans, system-ui, sans-serif))";
const r1 = (n: number) => Math.round(n * 10) / 10;

/** Type of the element in ArchiMate, when the document does not already speak ArchiMate. */
export const ELEMENT: Readonly<Record<string, string>> = {
  participant: "business-role", step: "business-process", transaction: "business-process", "event-subprocess": "business-process",
  task: "business-process", "user-task": "business-process", "service-task": "application-process", call: "business-process", subprocess: "business-process",
  "send-task": "business-process", "receive-task": "business-process", "manual-task": "business-process", "script-task": "application-process", "rule-task": "business-function",
  "event-start": "business-event", "event-end": "business-event", "event-catch": "business-event", "event-throw": "business-event", "event-boundary": "business-event",
  choice: "junction", parallel: "junction", inclusive: "junction", "event-gateway": "junction", complex: "junction",
  "data-input": "business-object", "data-output": "business-object", annotation: "meaning",
  actor: "business-actor", person: "business-actor", party: "business-collaboration", org: "business-actor", role: "business-role", lane: "business-role", pool: "business-actor",
  component: "application-component", service: "application-service", store: "data-object", data: "data-object", document: "business-object", system: "node",
  group: "grouping", stage: "grouping", zone: "grouping", entity: "data-object", class: "data-object", milestone: "business-event", state: "business-object",
};
export const RELATION: Readonly<Record<string, string>> = {
  flow: "triggering", next: "triggering", message: "flow", return: "flow", data: "access", trace: "flow", dependency: "serving", serves: "serving", contains: "composition",
  implements: "realization", creates: "association", async: "flow", default: "triggering", conditional: "triggering", reference: "association",
};


interface Pins { readonly document?: unknown; readonly entity?: string; readonly input?: Record<string, unknown>; readonly layer?: string }
const pins = (card: Card) => (card.pins ?? {}) as Pins;

interface Subject {
  document: import("@sentropic/diagram-core").SemanticDocument;
  id: string;
  entity: import("@sentropic/diagram-core").Entity;
  fallback?: true;
  visual: NonNullable<ReturnType<typeof archimateVisualOf>>;
}
function subject(card: Card): Subject {
  const own = pins(card);
  const id = own.entity ?? `entity:${card.id}`;
  const type = ELEMENT[card.type] ?? card.type;
  const document = own.document ?? {
    entities: { [id]: { id, profile: "archimate@2", type, attributes: {
      name: { kind: "text", value: card.title }, ...(card.type === "choice" ? { operator: { kind: "enum", value: "or" } } : {}), ...(own.layer ? { layer: { kind: "enum", value: own.layer } } : {}),
    } } }, relations: {}, typeDefinitions: {},
  };
  const semantic = document as import("@sentropic/diagram-core").SemanticDocument;
  const entity = semantic.entities[id]!;
  const visual = archimateVisualOf(semantic, entity);
  if (!visual) {
    if (type === "business-object") throw new Error("Unresolved ArchiMate element " + id);
    return { ...subject({ ...card, type: "business-object", pins: {} }), fallback: true };
  }
  return { document: semantic, id, entity, visual };
}


const inputOf = (card: Card, box: Size, { document, id }: Subject, collapsed: boolean) => ({
  document, entity: id, width: box.width, height: box.height, zone: card.container === true, collapsed, measure: cardMeasure,
  text: { title: card.title, ...(card.kicker === undefined ? {} : { kicker: card.kicker }), ...(card.body ? { body: card.body } : {}), ...(card.subtitle ? { subtitle: card.subtitle } : {}), ...(card.detail ? { detail: card.detail } : {}) },
  paddedHeader: pins(card).document === undefined,
  ...pins(card).input,
});

function icon(card: Card, entity: { type: string }, name: string | undefined, x: number, y: number, size: number, ink: string): Shape | undefined {
  if (card.marker?.kind === "archimate") return typeGlyph(card.marker.name, r1(x), r1(y), size, ink);
  const glyph = archimateSparxIconPath(name ?? "");
  if (glyph === undefined) return undefined;
  return { tag: "g", attrs: { "data-icon": name, transform: `translate(${r1(x)} ${r1(y)}) scale(${size / 16})`, "aria-hidden": "true" }, children: [
    path(entity.type === "representation" ? `${glyph}M1.5 5.5h13` : glyph, { fill: "none", stroke: ink, "stroke-width": 1.25, "stroke-linecap": "round", "stroke-linejoin": "round" }),
  ] };
}

function junction(operator: string, box: Size): CardPlan {
  const ink = archimateToken("junctionBorder", "#0f172a");
  return {
    ...box, text: [], rules: [], outline: "ellipse", font: FONT,
    shapes: [{ tag: "circle", attrs: operator === "or"
      ? { cx: 10, cy: 10, r: 9, fill: archimateToken("junctionFill", "#ffffff"), stroke: ink, "stroke-width": 2.5 } : { cx: 10, cy: 10, r: 10, fill: ink } }],
  };
}
const isJunction = (card: Card) => (ELEMENT[card.type] ?? card.type) === "junction";

function cardText(card: Card, box: Size, s: Subject, folded: boolean) {
  const raw = inputOf(card, box, s, folded);
  const input = ((folded || pins(card).document === undefined) && (card.subtitle ?? card.body) !== undefined ? { ...raw, text: { ...raw.text, body: card.subtitle ?? card.body } } : raw) as never;
  return { raw, laid: layoutCardText(input, s.entity, s.visual) };
}
/** The engine shortens a text that does not fit: the box grows by one line until all of it shows. */
function cardSize(source: Card, folded: boolean): Size {
  const card = source, s = subject(card);
  let box: Size = ARCHIMATE_CARD;
  // Each additional line grows the box, without changing the type or width.
  // A taller box can restore the full title size, consuming the first
  // increment. Compare missing space only at the same typography.
  let previous = Infinity, titleSize = 0;
  for (;;) {
    const { geo, overflow } = cardText(card, box, s, folded).laid;
    const missing = overflow
      .filter(item => item.slot !== "kicker")
      .reduce((sum, item) => sum + Math.max(0, item.neededPx - item.allocatedPx), 0);
    if (!missing || (geo.title.size === titleSize && missing >= previous)) break;
    titleSize = geo.title.size;
    previous = missing;
    box = { ...box, height: box.height + missing };
  }
  return box;
}

function leaf(card: Card, box: Size, s: Subject, toggle: PlanContext["toggle"]): CardPlan {
  const folded = toggle !== undefined;
  const { raw, laid } = cardText(card, box, s, folded);
  const paint = archimateLayerPaint(s.visual.layer);
  const { geo, box: { iy, kickY } } = laid;
  const typeLineCenter = kickY + geo.kicker.lineHeight / 2;
  const chevron = s.entity.type === "value-stream" && (raw as { stageShape?: string }).stageShape === "chevron";
  const sil = silhouette(geo, s.visual, s.entity.type, box.width, box.height, paint.fill, paint.border, chevron);
  const [x0, , x1] = sil.face;
  const side = archimateFoldSide(s.entity.type, (raw as { foldSide?: "left" | "right" }).foldSide);
  const ix = x1 - geo.inset - geo.icon - sil.ir - (folded && side === "right" ? CARD_GEOMETRY.toggleBoxSize : 0);
  const cx = (x0 + x1) / 2;
  const width = (line: string) => textWidth(line, "kicker", geo.kicker.size) + 0.5 * [...line].length;
  const kx = s.visual.shape === "rect-split-band" ? box.width / 4 : Math.min(cx, ix - geo.inset - Math.max(...laid.kicker.map(width)) / 2);
  const line = (slot: TextLine["slot"], text: string, x: number, top: number, font: { size: number; lineHeight: number }, extra: Partial<TextLine>): TextLine =>
    ({ slot, text, x: r1(x), y: r1(top + font.lineHeight / 2 + font.size * 0.35), size: font.size, anchor: "middle", fill: paint.ink, ...extra });
  let y = laid.top;
  const text = (s.fallback ? [] : laid.kicker).map((value: string, index: number) => line("kicker", value, kx, kickY + index * geo.kicker.lineHeight, geo.kicker, { spacing: "0.5", fill: paint.icon }));
  for (const value of laid.title) { text.push(line("title", value, cx, y, geo.title, { weight: 650 })); y += geo.title.lineHeight; }
  if (laid.desc.length > 0) y += 4;
  for (const value of laid.desc) { text.push(line("body", value, cx, y, geo.desc, { opacity: 0.85 })); y += geo.desc.lineHeight; }
  return {
    ...box, shapes: parseShapes(sil.d), glyph: icon(card, s.entity, s.visual.icon, ix, iy, geo.icon, paint.icon), text, rules: [], outline: "rect", font: FONT,
    toggle: toggle && { ...foldToggleBox(box.width, 2 * typeLineCenter, side), kind: "button" },
  };
}

const hasGroupingIcon = (card: Card, s: Subject) => s.visual.grouping && card.marker?.kind === "archimate";

function openText(card: Card, input: ArchimateSparxNodeInput, s: Subject, frameWidth = input.width) {
  const textInput = hasGroupingIcon(card, s) ? { ...input, width: frameWidth - g.icon - g.inset } : input;
  return layoutZoneText(textInput, s.entity, s.visual);
}

function open(card: Card, box: Size, s: Subject, toggle: PlanContext["toggle"], editable = false): CardPlan {
  const input = inputOf(card, box, s, false) as ReturnType<typeof inputOf> & { bandLayer?: string; columnCount?: number; columnRise?: number; layerLegend?: boolean; phoneInset?: boolean; foldSide?: "left" | "right" };
  const { width: w, height: h } = box;
  const paint = archimateLayerPaint(s.visual.layer);
  const nested = !s.visual.grouping;
  const band = input.bandLayer === undefined ? undefined : archimateLayerPaint(input.bandLayer as never);
  const laid = openText(card, input as ArchimateSparxNodeInput, s, w);
  const mark = laid.icon ?? (hasGroupingIcon(card, s) ? { x: laid.tabWidth + 4, y: 6 } : undefined);
  const two = laid.title.length > 1;
  const sil = silhouette(two && s.visual.shape === "rect-split-band" ? { ...g, band: 28 } : g, s.visual, s.entity.type, w, h, paint.fill, paint.border);
  const fill = band ? band.fill : archimateToken("groupingFill", "#f8fafc");
  const shapes: Shape[] = nested ? parseShapes(sil.d) : [
    { tag: "rect", attrs: { width: w, height: h, fill, "fill-opacity": band ? 0.5 : 1, stroke: paint.border, "stroke-width": 1.5, "stroke-dasharray": "7 5" } },
    { tag: "rect", attrs: { ...(editable && { "data-grouping-tab": "" }), x: input.phoneInset ? laid.start : undefined, width: laid.tabWidth, height: laid.tabHeight, fill: band ? band.fill : archimateToken("groupingTabFill", "#e2e8f0"), stroke: paint.border, "stroke-width": 1.5 } },
  ];
  const count = input.columnCount ?? 1;
  for (let i = 1; i < count; i += 1) shapes.push(path(`M${w * i / count} ${-(input.columnRise ?? 0)}V${h}`, { stroke: paint.border }));
  const extra: TextLine[] = [];
  if (input.layerLegend) {
    // A viewpoint legend: two layer rows inside the grouping.
    for (const [layer, name, y] of [["business", card.body, 65], ["application", card.subtitle, 102]] as const) {
      const ink = archimateLayerPaint(layer);
      shapes.push({ tag: "rect", attrs: { x: 12, y, width: w - 24, height: 32, fill: ink.fill, stroke: ink.border } });
      extra.push({ slot: "body", text: name ?? layer, x: 22, y: y + 22, size: 18, fill: ink.ink });
    }
  }
  if (!nested && card.detail) {
    // A note hung under the grouping.
    const wide = Math.min(w, Math.ceil(textWidth(card.detail, "title", g.tabTitle) * 1.07) + 36);
    shapes.push(path(`M${w / 2} ${h}V${h + 48}`, { stroke: paint.border, "stroke-width": 2 }), { tag: "rect", attrs: { x: w / 2 - wide / 2, y: h + 48, width: wide, height: 52, fill, stroke: paint.border } });
    extra.push({ slot: "detail", text: card.detail, x: 0, y: 34, shift: { x: w / 2, y: h + 48 }, size: g.tabTitle, weight: 700, anchor: "middle", fill: paint.ink });
  }
  const kickerY = two && s.visual.shape === "box-3d" ? 29 : laid.icon ? laid.icon.y + g.icon / 2 + g.tabKicker * 0.35 : two ? 15 : 20;
  const typeLineCenter = kickerY - g.tabKicker * 0.35;
  const preferredTitleY = two ? (nested ? 45 : 37) : nested ? 60 : 45;
  // The icon follows the top face of a typed frame, which can lower the type
  // baseline. Leave room for the type's descent and the title's ascent.
  const titleY = laid.kicker
    ? Math.max(preferredTitleY, kickerY + Math.ceil(g.tabKicker * 0.2 + g.tabTitle * 0.8))
    : preferredTitleY;
  const at = laid.centered ? { x: w / 2, anchor: "middle" as const } : { x: laid.start + 12 };
  return {
    ...box, shapes, glyph: mark && icon(card, s.entity, s.visual.icon, mark.x, mark.y, g.icon, paint.icon), rules: [], outline: "rect", font: FONT,
    text: [
      ...(!s.fallback ? [{ slot: "kicker" as const, text: laid.kicker, ...at, y: kickerY, size: g.tabKicker, spacing: "0.5", fill: paint.icon }] : []),
      ...laid.title.map((text: string, index: number): TextLine => ({ slot: "title", text, ...at, y: titleY + index * g.tabTitleLineHeight, size: g.tabTitle, weight: 700, fill: paint.ink })),
      ...extra,
    ],
    toggle: toggle && { ...foldToggleBox(w, 2 * typeLineCenter, archimateFoldSide(s.entity.type, input.foldSide)), kind: "button" },
  };
}

const LANE = 232, LANE_TEXT = 76;
const LANE_TYPE_SIZE = 18, LANE_TYPE_LINE = 22;
const laneTitles = (card: Card) => wrapText(card.title, "title", 26, LANE - 24);
function laneTypes(card: Card, { entity }: Subject) {
  const kicker = (card.kicker ?? entity.type.replace(/-/g, " ")).toUpperCase();
  const gutter = CARD_GEOMETRY.toggleInset + CARD_GEOMETRY.toggleBoxSize + 4;
  return wrapText(kicker, "kicker", LANE_TYPE_SIZE, (LANE - 2 * gutter) / 1.06);
}
/** A lane: the element that contains the steps, with its header in a left column. */
function side(card: Card, box: Size, s: Subject, toggle: PlanContext["toggle"]): CardPlan {
  const paint = archimateLayerPaint(s.visual.layer);
  const sil = s.visual.grouping
    ? [{ tag: "rect" as const, attrs: { width: box.width, height: box.height, fill: archimateToken("groupingFill", "#f8fafc"), stroke: paint.border, "stroke-width": 1.5, "stroke-dasharray": "7 5" } }]
    : parseShapes(silhouette(g, s.visual, s.entity.type, box.width, box.height, paint.fill, paint.border).d);
  const kickers = laneTypes(card, s);
  const titles = laneTitles(card);
  const wrappedTypeHeight = Math.max(0, kickers.length - 1) * LANE_TYPE_LINE;
  const top = Math.max(LANE_TEXT + wrappedTypeHeight, (box.height - titles.length * 30) / 2);
  const kickerY = top - 8 - wrappedTypeHeight;
  const typeLineCenter = kickerY - LANE_TYPE_SIZE * 0.35;
  const foldSide = archimateFoldSide(s.entity.type, (pins(card).input as { foldSide?: "left" | "right" } | undefined)?.foldSide);
  const left = foldSide === "left";
  return {
    ...box, shapes: sil, glyph: icon(card, s.entity, s.visual.icon, left ? LANE - g.inset - g.icon : g.inset, g.inset, g.icon, paint.icon), rules: [rule(LANE, 0, LANE, box.height, paint.border)], outline: "rect", font: FONT,
    text: [
      ...(s.fallback ? [] : kickers).map((text, index): TextLine => ({ slot: "kicker", text, x: LANE / 2, y: kickerY + index * LANE_TYPE_LINE, size: LANE_TYPE_SIZE, spacing: "0.5", anchor: "middle", fill: paint.icon })),
      ...titles.map((text, index): TextLine => ({ slot: "title", text, x: LANE / 2, y: top + 24 + index * 30, size: 26, weight: 700, anchor: "middle", fill: paint.ink })),
    ],
    toggle: toggle && { ...foldToggleBox(LANE, 2 * typeLineCenter, foldSide), kind: "button" },
  };
}

const specOf = (link: Link, editable: boolean) => {
  if (link.authored?.relation?.profile === "archimate@2") return archimateRelationOf(link.authored.relation)!;
  const own = (link as Link & { spec?: unknown }).spec;
  if (own !== undefined) return own as NonNullable<ReturnType<typeof archimateRelationOf>>;
  // A generic link has typed source and target roles. Its closest ArchiMate
  // equivalent is a directed association. A real association keeps its spec.
  const genericLink = editable && link.type === "link" && link.authored?.relation?.profile === "generic@2";
  const type = genericLink ? "association" : RELATION[link.type] ?? link.type;
  const attributes = type === "access" ? { accessMode: { kind: "enum", value: "write" } }
    : genericLink || link.type === "creates" ? { directed: { kind: "boolean", value: true } } : {};
  return archimateRelationOf({ id: link.id, profile: "archimate@2", type, endpoints: [], attributes } as never) ?? archimateRelationOf({ id: link.id, profile: "archimate@2", type: "association", endpoints: [], attributes: {} } as never)!;
};

export function archimate(labels: ReturnType<typeof import("../labels.js").viewLabels>, editable = false): NotationAdapter {
  const named = (card: Card): Card => card.marker?.kind === "archimate" ? card : card.authored && !card.kicker && !isJunction(card)
    ? { ...card, kicker: labels.element(card.type) ?? labels.archimateElementTypes?.[card.type] } : card.rows || card.pins?.document || card.pins?.dated ? card :
    { ...card, kicker: labels.element(ELEMENT[card.type] ?? card.type) ?? card.kicker };
  return {
  prepare: named,
  id: "archimate", gap: 18, maxDisplayScale: ARCHIMATE_MAX_DISPLAY_SCALE,
  measure: (card, folded) => isTable(card) ? measureTable(card, folded) : card.rows && !folded ? measureRows(card) : (isJunction(card) ? { width: 20, height: 20 } : card.pins?.band === true && !folded && !card.pins?.size ? { width: 260, height: 96, elastic: true } : (card.pins?.size as Size | undefined) ?? cardSize(card, folded)),
  /** A junction has no room for text: the question of a decision sits next to it. */
  outside(card) {
    if (!isJunction(card) || card.title === "") return undefined;
    const size = 22, line = 27, lines = wrapText(card.title, "title", size, 190);
    return { lines, size, line, weight: 650, ink: "var(--st-semantic-text-primary, #0f172a)", width: Math.ceil(Math.max(...lines.map((text) => textWidth(text, "title", size)))), height: lines.length * line };
  },
  frame(card, headerSide) {
    if (headerSide === "left") {
      const kickers = laneTypes(card, subject(card));
      return { top: 0, right: 0, bottom: 0, left: LANE, least: LANE_TEXT + Math.max(0, kickers.length - 1) * LANE_TYPE_LINE + laneTitles(card).length * 30 + 16 };
    }
    // Retain the normal heading width, then ask the painter how much extra
    // room its text needs, including split bands, bold and letter-spacing.
    const text = Math.max(tightest(card.title, "title", g.tabTitle), textWidth((card.kicker ?? "").toUpperCase(), "kicker", g.tabKicker) * 1.06);
    const top = 72;
    let least = Math.ceil(text + 2 * (g.inset + g.icon + g.dogear + CARD_GEOMETRY.toggleBoxSize) + g.tabPadding);
    const s = subject(card);
    const input = inputOf(card, { width: least, height: top }, s, false) as ArchimateSparxNodeInput;
    const fits = (width: number) => openText(card, { ...input, width }, s).overflow.length === 0;
    if (!fits(least)) {
      let high = least * 2;
      while (!fits(high)) high *= 2;
      while (least < high) {
        const middle = Math.floor((least + high) / 2);
        if (fits(middle)) high = middle;
        else least = middle + 1;
      }
    }
    return { top, right: 0, bottom: 0, left: 0, least };
  },
  plan(source, box, { headerSide, toggle, phone }) {
    if (isTable(source)) return tablePlan(source, toggle, phone ? box : undefined);
    const card = source, s = subject(card);
    if (card.rows && !toggle) {
      const paint = archimateLayerPaint(s.visual.layer);
      const glyph = icon(card, s.entity, s.visual.icon, box.width - g.inset - g.icon, g.inset, g.icon, paint.icon);
      // The class compartments own the separators. The data-object
      // silhouette would paint a second line at its unrelated type band.
      const shell = (size: Size) => [rect(0, 0, size.width, size.height, { fill: paint.fill, stroke: paint.border, "stroke-width": g.stroke })];
      return { ...rowsPlan(card, box, { ink: paint.ink, muted: paint.icon, rule: paint.border, inset: 0, font: FONT, shell }), glyph };
    }
    if (s.visual.operator !== undefined) return junction(s.visual.operator, box);
    // A grouping without children is still a frame. It has no toggle.
    if (card.container !== true) return s.visual.grouping ? open(card, box, s, undefined) : leaf(card, box, s, undefined);
    if (toggle?.collapsed === true) return leaf(card, box, s, toggle);
    return headerSide === "left" ? side(card, box, s, toggle) : open(card, box, s, toggle, editable);
  },
  arrows(links) {
    const standard = links.filter(({ link }) => link.ends || link.classRelation);
    const archimate = links.filter(({ link }) => !link.ends && !link.classRelation);
    const standardPlans = drawArrows(standard, ({ link }) => link.classRelation
      ? { ...plainStyle(link), width: 2, head: 3.5, radius: 9 } : plainStyle(link));
    if (!archimate.length) return standardPlans;
    if (!standard.length && archimate.every(({ heads }) => heads === "none")) return drawArrows(archimate, () => ({ stroke: LINK_STROKE, width: 2, radius: 9 }));
    const edges = archimate.map(({ link, points }) => ({ occurrence: link.id, points, spec: specOf(link, editable), radius: 9, ink: LINK_STROKE }));
    const shafts = renderArchimateShaftsByOccurrence(edges as never, undefined);
    const plans = new Map<string, ArrowPlan>(links.map(({ link }) => [link.id,
      standardPlans.get(link.id) ?? { shaft: parseShapes(shafts.get(link.id) ?? ""), heads: [] }]));
    if (archimate.some(({ link }) => link.authored)) {
      for (const { occurrence, svg } of archimateHeadsByOwner(edges as never)) {
        const plan = plans.get(occurrence)!;
        plans.set(occurrence, { ...plan, heads: [...plan.heads, ...parseShapes(svg)] });
      }
      return plans;
    }
    const heads = parseShapes(renderArchimateHeadLayer(edges as never));
    const first = archimate[0]?.link.id;
    if (first !== undefined) plans.set(first, { shaft: plans.get(first)!.shaft, heads });
    return plans;
  },
  /** Colour means layer in ArchiMate: the legend names the layers of the drawing. */
  legend(cards) {
    const used = new Set(cards.map((card) => subject(card).visual.layer as string));
    const rows = labels.layers.filter(({id}) => used.has(id)).map(({id, label}) => { const paint = archimateLayerPaint(id); return { label, fill: paint.fill, stroke: paint.border }; });
    return rows.length > 1 ? rows : [];
  },
  label: link => link.ends ? plainLabel(link) : ({ surface: "var(--st-semantic-surface-default, #ffffff)", border: LINK_STROKE, borderWidth: 2, ink: "var(--st-semantic-text-primary, #172033)" }),
};
}
