// Content, notation, layout: the three choices meet here, and nowhere else.
import { cardDisplayScale, DEFAULT_EDGE_LABEL_SIZE, themedDisplayScale } from "../displayScale.js";
import type { Card, CardPlan, CardSize, Graph, Insets, Layout, LayoutInput, LayoutPlan, Link, Outside, Rect, Size, Vec } from "./model.js";
import type { NotationAdapter, Shape } from "./model.js";
import { authoredBend } from "./model.js";
import { viewLabels } from "./labels.js";
import { languageOf } from "../presentation/diagramSceneLabels.js";
import { isTable } from "./notations/rows.js";
import { marked } from "./notations/shared.js";
import { group, textShape, cardShape, guideShape, labelShape } from "./shapes.js";
import { crosses, headBounds, overlaps, routeLinks, sidePortHeight } from "./links.js";
import { spaceEditableLinks } from "./layouts/editable-spacing.js";
import { labelSize, textWidth, wrapText } from "./text.js";
import { nearestFree } from "./fileLabel.js";
import { typeKeyLegend } from "./type-key.js";

export interface SceneOptions {
  readonly adapter: NotationAdapter; readonly labels: ReturnType<typeof viewLabels>; readonly layout: Layout; readonly title: string;
  readonly collapsed?: ReadonlySet<string> | undefined;
  /** Prefix of the gradient ids: two drawings never share one. */
  readonly prefix: string;
  readonly editable?: boolean;
  readonly locale?: string | undefined;
  readonly placeManual?: (plan: LayoutPlan, input: LayoutInput) => LayoutPlan;
  readonly legendWidth?: number | undefined;
  readonly typeKey?: { readonly width: number; readonly viewportWidth: number | undefined; readonly locale: string | undefined };
  readonly maxDisplayScale?: number | undefined;
  readonly pad?: number | undefined;
  /** Requested label size in drawing units. Compact steps have their own phone typography. */
  readonly label?: number | undefined;
  readonly layoutLabel?: number | undefined;
}
/** Geometry of the drawing, for the sweep. */
export interface SceneFacts {
  readonly boxes: readonly { readonly id: string; readonly type: string; readonly rect: Rect; readonly outline: string; readonly headerSide?: "top" | "left"; readonly container: boolean; readonly folded: boolean; readonly toggle: boolean; /** Folded lane or closed pool, drawn over the whole width. */ readonly strip?: boolean; readonly parents: readonly string[]; readonly hung?: string | undefined }[];
  readonly links: readonly { readonly id: string; readonly from: string; readonly to: string; readonly points: readonly Vec[];
    readonly originals?: readonly string[]; readonly member?: number; readonly headBoxes?: readonly Rect[];
    readonly bendIndices?: readonly number[];
    readonly joined?: boolean; readonly label?: { readonly fallback?: true; readonly box: Rect; readonly lines: readonly string[]; readonly text: string } | undefined }[];
  readonly texts: readonly { readonly id: string; readonly box: Rect; readonly side: string }[];
  /** Horizontal text of the open containers. */
  readonly headings: readonly { readonly owner: string; readonly rect: Rect }[];
  /** Links that the engine router left with a fault, and that were rerouted. */
  readonly repaired: readonly string[];
  /** The links of a sequence end on the line under a card. */
  readonly lifelines?: boolean | undefined;
}
export interface ViewPlan {
  /** Scale of the world at 100%. Width and height below remain in world units. */
  readonly maxDisplayScale: number;
  readonly commands: readonly { readonly layout: "file" | "workflow"; readonly label: string }[];
  /** The type key and narrow colour legends use CSS pixels outside the scroll surface. */
  readonly legend?: { readonly title: string; readonly root: Shape; readonly typeKey?: true; readonly viewportWidth?: number | undefined };
  readonly diagnostics?: readonly { readonly severity: "warning"; readonly code: "card-size-ignored"; readonly cards: readonly string[]; readonly message: string }[];
  readonly root: Shape; readonly width: number; readonly height: number; readonly containers: readonly string[]; readonly facts: SceneFacts }


/** Folding changes the content, not the paint: the card becomes a leaf and its links move to it. */
export function foldGraph(graph: Graph, collapsed: ReadonlySet<string>, labels: ReturnType<typeof viewLabels>): Graph {
  const cards = new Map(graph.cards.map((card) => [card.id, card]));
  const seat = (id: string): string => {
    // What hangs under a card follows it: it is hidden only when the card itself is.
    const host = cards.get(id)?.attach;
    if (host !== undefined) {
      const visible = seat(host);
      return visible === host ? id : visible;
    }
    let at: string | undefined = id, found = id;
    while (at !== undefined) { const parent: string | undefined = cards.get(at)?.parent; if (parent !== undefined && collapsed.has(parent)) found = parent; at = parent; }
    return found;
  };
  const kept = graph.cards.filter((card) => seat(card.id) === card.id);
  const merged = new Map<string, Link & { readonly count: number }>();
  for (const link of graph.links) {
    const from = seat(link.from), to = seat(link.to);
    if (from === to && (from !== link.from || to !== link.to)) continue;
    const key = JSON.stringify(from === link.from && to === link.to ? [link.id] : [from, to, link.type]);
    const known = merged.get(key);
    const hint = link.authored;
    if (hint && (from !== link.from || to !== link.to)) {
      const originals = [...new Set([...(known?.authored?.originals ?? []), ...hint.originals])];
      merged.set(key, { ...(known ?? link), from, to, count: originals.length,
        ...(originals.length > 1 && { id: "aggregate/" + originals[0] }),
        label: originals.length > 1 ? labels.links(originals.length) : link.label,
        authored: { ...hint, originals, bends: undefined, fromPort: from === link.from ? hint.fromPort : undefined,
          toPort: to === link.to ? hint.toPort : undefined } });
    } else {
      merged.set(key, known === undefined ? { ...link, from, to, count: 1 } : { ...known, count: known.count + 1, label: labels.links(known.count + 1) });
    }
  }
  // An association wholly inside a fold has no visible junction.
  const links = [...merged.values()];
  const hidden = new Set(kept.filter(c => c.junctionFor && new Set(links.filter(l => l.to === c.id).map(l => l.from)).size < 2).map(c => c.id));
  return { cards: kept.filter(c => !hidden.has(c.id)).map(card => collapsed.has(card.id) && card.container
    ? { ...card, ...(card.authored && { pins: { ...card.pins, folded: true } }),
      footer: card.footer ?? labels.members(graph.cards.filter(child => child.parent === card.id && !child.attach).length) } : card),
    links: links.filter(l => !hidden.has(l.to)), phases: graph.phases, axis: graph.axis, legend: graph.legend };
}

const BAND = new Set(["lane", "pool"]);
const ZERO: Insets = { top: 0, right: 0, bottom: 0, left: 0 };
const sizeDiffers = (stored: Size | undefined, drawn: Size) => !!stored &&
  ((stored.width > 0 && stored.width !== drawn.width) || (stored.height > 0 && stored.height !== drawn.height));

export function planScene(source: Graph, options: SceneOptions): ViewPlan {
  const { adapter, labels, layout, label = DEFAULT_EDGE_LABEL_SIZE } = options;
  const text = Math.max(DEFAULT_EDGE_LABEL_SIZE, label);
  const parentIds = new Set(source.cards.map(card => card.parent));
  const normalized = { ...source, cards: source.cards.map(card => ({ ...card, container: parentIds.has(card.id) })) };
  const raw = layout.prepare?.(normalized) ?? normalized;
  const parents = new Set(raw.cards.map(card => card.parent));
  const prepared = { ...raw, cards: raw.cards.map(card => ({ ...card, container: parents.has(card.id) })) };
  const known = new Set(prepared.cards.map((card) => card.id));
  const tables = new Set(prepared.cards.filter((card) => card.type === "entity" && card.pins?.document !== undefined).map((card) => card.id));
  const containers = prepared.cards.filter((card) => (card.container && prepared.cards.some((child) => child.parent === card.id)) || tables.has(card.id)).map((card) => card.id);
  const collapsed = new Set([...(options.collapsed ?? [])].filter((id) => containers.includes(id)));
  const folded = foldGraph({ ...prepared, links: prepared.links.filter((link) => known.has(link.from) && known.has(link.to)) }, collapsed, labels);

  // A component hangs under its activity, or is named in the footer of its card.
  const attachmentsOf = (items: readonly Card[]) => {
    const attached = new Map<string, Card[]>();
    for (const card of items) if (card.attach) attached.set(card.attach, [...(attached.get(card.attach) ?? []), card]);
    return attached;
  };
  const prepareCards = (items: readonly Card[], attached: ReadonlyMap<string, Card[]>): Card[] =>
    items.filter((card) => !card.attach).map(source => {
      const item = adapter.id === "atlas" && source.pins?.participantKind !== undefined ? source : marked(source);
      const named = item.title || !adapter.defaultGatewayTitle ? item : { ...item, title: labels.gateway(item.type) };
      const base = adapter.prepare?.(named) ?? named;
      const card = tables.has(base.id) ? { ...base, pins: { ...base.pins, fieldCount: labels.fieldCount } } : base;
      const mine = attached.get(card.id);
      if (!mine) return card;
      return adapter.hang ? { ...card, pins: { ...card.pins, hung: true } } : { ...card, footer: card.footer ?? mine.map((item) => item.title).join(", ") };
    });
  const ignoresSize = (item: Card) => adapter.id !== "bpmn" && !item.attach &&
    (!item.container || collapsed.has(item.id)) && !isTable(item) && !item.rows &&
    item.type !== "junction" && !item.junctionFor && !BAND.has(item.type) &&
    item.pins?.band !== true && item.pins?.row !== true;
  const storedSizes = new Map(folded.cards.filter(item =>
    ignoresSize(item) && (item.authored || item.pins?.size !== undefined))
    .map(item => [item.id, { authored: item.authored, pinned: item.pins?.size as Size | undefined }]));
  const naturalCards = new Set(storedSizes.keys());
  const sceneCards = adapter.sizeScene?.(prepareCards(prepared.cards, attachmentsOf(prepared.cards)));
  const attached = attachmentsOf(folded.cards);
  const cards = prepareCards(folded.cards, attached).map(card => {
    const base = sceneCards?.get(card.id) ?? card;
    return naturalCards.has(card.id) ? { ...base, pins: { ...base.pins, size: undefined } } : base;
  });
  const card = new Map(cards.map((item) => [item.id, item]));
  const isOpen = (item: Card) => item.container === true && !tables.has(item.id) && containers.includes(item.id) && !collapsed.has(item.id);
  const sizes = new Map<string, CardSize>(cards.filter(item => !isOpen(item)).map(item => {
    const size = adapter.measure(item, collapsed.has(item.id), layout.phone);
    return [item.id, naturalCards.has(item.id) ? { ...size, height: Math.max(size.height, size.width * 9 / 16) } : size];
  }));
  if (adapter.id === "bpmn") {
    const incidents = new Map<string, number>();
    for (const { from, to } of folded.links) if (from !== to && sizes.get(from)?.elastic && sizes.get(to)?.elastic) {
      incidents.set(from, (incidents.get(from) ?? 0) + 1);
      incidents.set(to, (incidents.get(to) ?? 0) + 1);
    }
    for (const [id, count] of incidents) {
      const size = sizes.get(id)!;
      if (sidePortHeight(count) > size.height) sizes.set(id, { ...size, height: sidePortHeight(count) });
    }
  }
  if (layout.phone) {
    const ratio = 16 / 9;
    const uniform = [...sizes].filter(([id, size]) => ignoresSize(card.get(id)!) && size.width >= 60);
    const width = Math.ceil(Math.max(0, ...uniform.map(([, size]) => Math.max(size.width, size.height * ratio))));
    for (const [id] of uniform) sizes.set(id, { width, height: width / ratio });
  }
  const hung = new Map<string, ReadonlyMap<string, Rect>>();
  const outside = new Map<string, Outside>();
  const margins = new Map<string, Insets>();
  for (const [id, size] of sizes) {
    const item = card.get(id)!, title = adapter.outside?.(item), mine = attached.get(id);
    const boxes = mine && adapter.hang?.(item, size, mine);
    if (boxes) hung.set(id, boxes);
    if (title) outside.set(id, title);
    // A junction is a dot: it keeps room for the stub of its links.
    const overhang = boxes ? Math.max(...[...boxes.values()].map(box => Math.max(-box.x, box.x + box.width - size.width))) : 0;
    const wide = Math.max(size.width < 60 ? 24 : 0, title ? (title.width - size.width) / 2 : 0, overhang), tall = title ? title.height + 10 : 0;
    margins.set(id, { left: wide, right: wide, top: tall, bottom: Math.max(tall, boxes ? Math.max(...[...boxes.values()].map((box) => box.y + box.height - size.height)) : 0) });
  }
  // What hangs under an open container needs its room too.
  for (const item of cards) { const mine = attached.get(item.id); if (mine && adapter.hang && isOpen(item)) margins.set(item.id, { ...ZERO, bottom: Math.max(...[...adapter.hang(item, { width: 600, height: 0 }, mine).values()].map((box) => box.y + box.height)) }); }
  const links = folded.links;
  const input = {
    naturalCards,
    graph: { cards: cards.map(item => {
      if (isOpen(item)) return item;
      const box = item.authored, size = sizes.get(item.id)!;
      const authored = box && naturalCards.has(item.id) ? {
        // The stored rectangle supplies the anchor, even when it was too small.
        x: box.x + (box.width - size.width) / 2, y: box.y + (box.height - size.height) / 2,
        width: size.width, height: size.height,
      } : box;
      return { ...item, container: undefined, ...(authored && { authored }) };
    }), links, phases: folded.phases, axis: folded.axis, legend: folded.legend },
    size: (id: string) => sizes.get(id) ?? { width: 0, height: 0 }, margin: (id: string) => margins.get(id) ?? ZERO, frame: (id: string, side: "top" | "left") => adapter.frame(card.get(id)!, side), gap: adapter.gap, labelSize: (link: Link) => (link.label ? labelSize(link.label, options.layoutLabel ?? text) : { width: 0, height: 0 }),
  };
  const placed = layout.place(input);
  // Reserve the phone lettering at a 0.30 fit before painting. Keep this
  // geometry stable when the viewport grows or the user changes the zoom.
  const spaced = options.editable ? spaceEditableLinks(placed, { ...input,
    labelSize: link => labelSize(link.label!, Math.max(40, options.layoutLabel ?? 18)),
  }, adapter.id === "archimate" && options.legendWidth !== undefined ? Math.max(84, text * 1.92 + 24) : undefined) : placed;
  // Manual anchors use displayed coordinates, which already include the label space.
  const plan = options.placeManual?.(spaced, input) ?? spaced;
  const headerSide = (id: string) => plan.headers?.get(id) ?? "top";

  // Under an open container they start at its border: its own mark stays free.
  for (const item of cards) { const mine = attached.get(item.id), box = plan.boxes.get(item.id); if (mine && adapter.hang && box && isOpen(item)) hung.set(item.id, new Map([...adapter.hang(item, box, mine)].map(([id, part]) => [id, { ...part, y: box.height }]))); }
  const drawn = cards.filter((item) => plan.boxes.has(item.id));
  const toggleFor = (item: Card) => containers.includes(item.id) ? {
    collapsed: collapsed.has(item.id), label: (collapsed.has(item.id) ? labels.expand : labels.collapse)(item.title),
  } : undefined;
  const planOf = (item: Card): CardPlan => {
    const rect = plan.boxes.get(item.id)!;
    const base = adapter.plan(item, rect, { headerSide: headerSide(item.id), toggle: toggleFor(item), phone: layout.phone });
    const label = plan.fixedLabels?.get(item.id);
    if (!label) return base;
    const lines = base.text.filter(line => line.slot === "title");
    if (!lines.length) return base;
    // Preserve the lettering and interline spacing of the notation.
    // The file supplies the centre, including for vertical band names.
    const first = lines[0]!, last = lines.at(-1)!;
    const x = label.x - rect.x + label.width / 2, y = label.y - rect.y + label.height / 2;
    const vertical = first.rotate === -90;
    const middle = vertical ? (first.x + last.x) / 2 : (first.y + last.y) / 2;
    return { ...base, text: base.text.map(line => line.slot !== "title" ? line : {
      ...line, anchor: "middle", x: x + (vertical ? line.x - middle + line.size * 0.34 : 0),
      y: y + (vertical ? 0 : line.y - middle + line.size * 0.34),
    }) };
  };
  const plans = new Map<string, CardPlan>(drawn.map((item) => [item.id, planOf(item)]));
  const parentsOf = (id: string): string[] => { const parent = card.get(id)?.parent; return parent === undefined || !card.has(parent) ? [] : [parent, ...parentsOf(parent)]; };

  // ---- links
  const visible = links.filter((link) => !plan.hidden?.has(link.id) && plan.boxes.has(link.from) && plan.boxes.has(link.to));
  if (plan.drawingLinks) visible.push(...plan.drawingLinks);
  const open = drawn.filter(isOpen);
  const headers = open.map((item): Rect => {
    const box = plan.boxes.get(item.id)!, side = headerSide(item.id), frame = adapter.frame(item, side);
    return side === "left" ? { x: box.x, y: box.y + 8, width: Math.max(20, frame.left - 10), height: Math.max(20, box.height - 16) } : { x: box.x + 8, y: box.y, width: Math.max(20, box.width * 0.45), height: Math.max(20, frame.top - 14) };
  });
  // The layout stretched it over the drawing: a closed pool, a folded lane. Elsewhere it is a card like another.
  const elastic = (item: Card) => sizes.get(item.id)?.elastic === true, stretched = (item: Card) => elastic(item) && (plan.boxes.get(item.id)!.width > sizes.get(item.id)!.width + 4 || drawn.every((other) => other.parent !== undefined || elastic(other)));
  const titles = open.flatMap(item => {
    const box = plan.boxes.get(item.id)!;
    return plans.get(item.id)!.text.filter(line => line.rotate === undefined && line.text !== "").map(line => {
      // Reserve the enlarged heading before routing in the editable overview.
      const size = options.editable ? Math.max(line.size, 54) : line.size;
      const width = textWidth(line.text, "title", size);
      const x = box.x + (line.anchor === "middle" ? line.x - width / 2 : line.anchor === "end" ? line.x - width : line.x);
      return { owner: item.id, rect: { x, y: box.y + line.y - size, width, height: size * 1.3 } };
    });
  });
  const { routes, repaired, arrows } = routeLinks({
    adapter, plan, links: visible, text, headers, onConnector: layout.phone || options.editable === true, contiguous: adapter.gap === 0,
    nodes: drawn.map((item) => { const rect = plan.boxes.get(item.id)!, { outline } = plans.get(item.id)!; return { id: item.id, rect, outline, open: isOpen(item), parents: parentsOf(item.id), parent: item.parent, strip: !isOpen(item) && stretched(item), band: BAND.has(item.type), halo: outline !== "rect" && rect.width < 60 ? 24 : 0 }; }),
    titles,
    captions: [...outside].flatMap(([id, title]) => {
      const anchor = plan.fixedLabels?.get(id);
      if (!anchor || !plan.boxes.has(id)) return [];
      return [{ x: anchor.x + (anchor.width - title.width) / 2, y: anchor.y + (anchor.height - title.height) / 2 - title.size * 0.14,
        width: title.width, height: title.height + title.size * 0.14 }];
    }),
    hung: [...hung].flatMap(([host, boxes]) => { const box = plan.boxes.get(host)!; return [...boxes.values()].map((part) => ({ host, rect: { ...part, x: part.x + box.x, y: part.y + box.y } })); }),
  });
  const routed = new Map(routes);

  // ---- a link that goes around the last column stays inside the bands
  if (plan.grow && plan.grow.length > 0) {
    const edge = Math.min(...plan.grow.map((id) => { const box = plan.boxes.get(id)!; return box.x + box.width; }));
    const reach = Math.max(...visible.filter(link => !(elastic(card.get(link.from)!) && elastic(card.get(link.to)!))).flatMap(link => routed.get(link.id) ?? []).flatMap((route) => [...route.points.map((p) => p.x), ...(route.label ? [route.label.box.x + route.label.box.width] : [])]), 0);
    const last = Math.max(...drawn.filter((item) => !plan.grow!.includes(item.id)).map((item) => { const box = plan.boxes.get(item.id)!; return box.x + box.width; }));
    if (reach > last + 4 && reach + 22 > edge) for (const id of plan.grow) {
      const box = plan.boxes.get(id)!;
      (plan.boxes as Map<string, Rect>).set(id, { ...box, width: box.width + reach + 22 - edge });
      plans.set(id, planOf(card.get(id)!));
    }
  }

  // ---- outside titles: the first side where neither a link, a label nor a card passes
  const texts: { id: string; box: Rect; side: string; title: Outside; anchor: "start" | "middle" | "end" }[] = [];
  const leaves = drawn.filter((item) => !isOpen(item)).map((item) => plan.boxes.get(item.id)!);
  for (const [id, wide] of outside) {
    const box = plan.boxes.get(id);
    if (!box) continue;
    const authored = plan.fixedLabels?.get(id);
    if (authored) {
      texts.push({ id, side: "file", title: wide, anchor: "middle", box: authored });
      continue;
    }
    const cx = box.x + box.width / 2, gap = 10;
    // Beside an event the text starts after the circle; beside a gateway it uses the free corner.
    const beside = plans.get(id)!.outline === "diamond" ? box.width * 0.14 + 8 : box.width * 0.4 + 8;
    const candidates = [wide, ...(wide.narrow ? [wide.narrow] : [])].flatMap((title, narrow) => [
      { side: "below", x: cx - title.width / 2, y: box.y + box.height + gap, anchor: "middle" as const },
      { side: "above", x: cx - title.width / 2, y: box.y - gap - title.height, anchor: "middle" as const },
      { side: "above-right", x: cx + beside, y: box.y - title.height + Math.min(box.height * 0.22, 24), anchor: "start" as const },
      { side: "below-right", x: cx + beside, y: box.y + box.height - Math.min(box.height * 0.22, 24), anchor: "start" as const },
      { side: "above-left", x: cx - beside - title.width, y: box.y - title.height + Math.min(box.height * 0.22, 24), anchor: "end" as const },
      { side: "below-left", x: cx - beside - title.width, y: box.y + box.height - Math.min(box.height * 0.22, 24), anchor: "end" as const },
    ].map((seat, i) => ({ ...seat, title, order: i * 0.1 + narrow * 0.05 })));
    const cost = (c: (typeof candidates)[number]) => {
      const r = { x: c.x, y: c.y, width: c.title.width, height: c.title.height };
      let sum = 0;
      for (const route of routed.values()) { if (crosses(route.points, r, 5)) sum += 10; if (route.label && overlaps(route.label.box, r, 6)) sum += 10; }
      for (const leaf of leaves) if (leaf !== box && overlaps(leaf, r, 4)) sum += 20;
      for (const text of texts) if (overlaps(text.box, r, 4)) sum += 20;
      for (const item of open) { const b = plan.boxes.get(item.id)!; if (overlaps(b, r) && !(r.x >= b.x + 2 && r.y >= b.y + 2 && r.x + r.width <= b.x + b.width - 2 && r.y + r.height <= b.y + b.height - 2)) sum += 6; }
      for (const header of headers) if (overlaps(header, r, 2)) sum += 8;
      return sum;
    };
    const best = candidates.map((c) => ({ c, score: cost(c) + c.order })).sort((a, b) => a.score - b.score)[0]!.c;
    texts.push({ id, side: best.side, title: best.title, anchor: best.anchor, box: { x: best.x, y: best.y, width: best.title.width, height: best.title.height } });
  }

  // Keep authored names clear of the drawing without changing their font.
  const labelObstacles = [...leaves, ...headers, ...texts.map(text => text.box)];
  if (visible.some(link => link.authored?.labelBounds)) {
    for (const arrow of arrows.values()) labelObstacles.push(...arrow.heads.flatMap(headBounds));
  }
  for (const link of visible) {
    const anchor = link.authored?.labelBounds;
    const route = routed.get(link.id);
    if (!anchor || !route?.label) continue;
    const { width, height } = route.label.box;
    const box = nearestFree({ width, height,
      x: anchor.x + (anchor.width - width) / 2,
      y: anchor.y + (anchor.height - height) / 2 }, labelObstacles);
    routed.set(link.id, { ...route, label: { box, lines: route.label.lines } });
    labelObstacles.push(box);
  }

  // ---- paint
  const visibleTypes = options.typeKey && new Set<string>();
  const paintCard = (item: Card, cardPlan: CardPlan, rect: Rect, toggle?: ReturnType<typeof toggleFor>) => {
    if (visibleTypes) {
      const type = cardPlan.glyph?.attrs["data-archimate-type"];
      if (typeof type === "string") visibleTypes.add(type);
    }
    return cardShape(cardPlan, rect, item.id, options.prefix, toggle);
  };
  const nested = (item: Card) => parentsOf(item.id).length;
  const locked = (shape: Shape, reason: Card["lockReason"]): Shape => reason ? {
    ...shape,
    attrs: { ...shape.attrs, "data-locked": "true", "aria-disabled": "true", "aria-label": labels.lockedBpmn(reason) },
    children: [{ tag: "title", attrs: {}, content: labels.lockedBpmn(reason) }, ...(shape.children ?? [])],
  } : shape;
  const lockedLinks = new Map(visible.filter(link => link.lockReason).map(link => [link.id, link.lockReason]));
  const shapesFor = (item: Card): Shape[] => {
    const rect = plan.boxes.get(item.id)!, boxes = hung.get(item.id);
    const base = plans.get(item.id)!;
    const final = adapter.finish?.(item, rect, base, drawn, plan.boxes) ?? base;
    const body = locked(paintCard(item, final, rect, toggleFor(item)), item.lockReason);
    if (!boxes) return [body];
    return [body, ...attached.get(item.id)!.map(part => {
      const at = boxes.get(part.id)!;
      return locked(paintCard(part, adapter.plan(part, at, { headerSide: "top" }), { ...at, x: rect.x + at.x, y: rect.y + at.y }), part.lockReason);
    })];
  };
  const back = plan.guides.filter((guide) => guide.role === "band");
  const front = plan.guides.filter((guide) => guide.role !== "band" && guide.role !== "legend");
  const body: Shape[] = [
    ...back.map(guideShape),
    ...open.sort((a, b) => nested(a) - nested(b)).flatMap(shapesFor),
    ...front.map(guideShape),
    ...[...arrows].filter(([, a]) => a.shaft.length).map(([id, a]) => locked(group({ "data-link": id }, a.shaft), lockedLinks.get(id))),
    ...[...arrows].filter(([, a]) => a.heads.length).map(([id, a]) => group({ "data-head": id }, a.heads)),
    ...drawn.filter(item => !isOpen(item)).flatMap(shapesFor),
    ...texts.map(({ id, box, title, anchor, side }) => group({ "data-outside": id, "font-size": title.size, "font-weight": title.weight, fill: title.ink, "text-anchor": anchor },
      title.lines.map((line, i) => textShape(line, { x: anchor === "start" ? box.x : anchor === "end" ? box.x + box.width : box.x + box.width / 2, y: box.y + (side === "file" ? (box.height - title.height) / 2 : 0) + i * title.line + title.size * 0.86 })))),
    ...visible.flatMap(link => {
      const seat = routed.get(link.id)?.label;
      return seat ? [labelShape(link.id, seat.box, seat.lines, adapter.label(link), text, !options.editable && plan.fixedLabels?.has(link.id))] : [];
    }),
  ];

  // ---- frame
  const all: Rect[] = [...plan.boxes.values(), ...[...plan.fixedLabels ?? []].filter(([id]) => plan.boxes.has(id)).map(([, rect]) => rect), ...texts.map((text) => text.box), ...[...routed.values()].flatMap((route) => [...route.points.map((p) => ({ ...p, width: 0, height: 0 })), ...(route.label ? [route.label.box] : [])]), ...plan.guides.flatMap(guideBox),
    ...[...hung].flatMap(([id, boxes]) => { const host = plan.boxes.get(id)!; return [...boxes.values()].map((box) => ({ ...box, x: box.x + host.x, y: box.y + host.y })); })];
  if (!all.length || (!options.editable && drawn.some(item => item.authored))) all.push({ x: 0, y: 0, width: 1, height: 1 });
  const pad = options.pad ?? 12;
  const x = Math.floor(Math.min(...all.map((r) => r.x)) - pad), y = Math.floor(Math.min(...all.map((r) => r.y)) - pad);
  let width = Math.ceil(Math.max(...all.map((r) => r.x + r.width)) + pad) - x, height = Math.ceil(Math.max(...all.map((r) => r.y + r.height)) + pad) - y;
  // The legend names colours that are in the drawing: tones of the content, or colours of the notation.
  const toned = adapter.legend === undefined || plan.guides.some((guide) => guide.role === "dot" && guide.tone !== undefined);
  const items = folded.legend === undefined ? [] : toned ? folded.legend : adapter.legend!(drawn.filter((item) => !isOpen(item)));
  const column = options.legendWidth;
  let legend: ViewPlan["legend"];
  if (options.typeKey && visibleTypes && visibleTypes.size) {
    legend = { title: labels.legend, typeKey: true, viewportWidth: options.typeKey.viewportWidth,
      root: typeKeyLegend(visibleTypes, items, labels.legend, options.typeKey.width, options.typeKey.locale) };
  } else if (items.length && column) {
    // Reuse the same swatches as the horizontal key. One row per meaning,
    // with room for translated labels to wrap at the actual frame width.
    const rows: Shape[] = [];
    let top = 8;
    for (const item of items) {
      const lines = wrapText(item.label, "body", 16, column - 60);
      const row = guideShape({ role: "legend", at: { x: 12, y: top + 12 }, items: [{ ...item, label: lines[0]! }] });
      rows.push({ ...row, attrs: { ...row.attrs, "font-size": 16 }, children: [
        ...row.children!, ...lines.slice(1).map((line, i) => textShape(line, { x: 46, y: top + 19 + (i + 1) * 22 })),
      ] });
      top += 22 * lines.length + 8;
    }
    legend = { title: labels.legend, root: { tag: "svg", attrs: {
      width: column, height: top, viewBox: [0, 0, column, top].join(" "), "aria-label": labels.legend,
    }, children: rows } };
  } else if (items.length) {
    body.push(guideShape({ role: "legend", at: { x: x + pad, y: y + height + 26 }, items }));
    height += 52;
  }
  // Retained rectangles and class/table painters can have a different
  // footprint from the notation. Count extra lines vertically only.
  let maxDisplayScale = adapter.maxDisplayScale;
  for (const item of drawn) {
    const { width, height } = plan.boxes.get(item.id)!;
    const leaf = !isOpen(item) && !stretched(item);
    const title = Math.max(0, ...plans.get(item.id)!.text.filter(t => t.slot === "title").map(t => t.size));
    const fixedHeight = !naturalCards.has(item.id) && (item.authored || item.pins?.size || (item.pins?.placed && item.pins.fileSize));
    maxDisplayScale = Math.min(maxDisplayScale,
      cardDisplayScale(leaf ? width : 0, leaf && fixedHeight ? height : 0, title));
  }
  maxDisplayScale = themedDisplayScale(maxDisplayScale, options.maxDisplayScale);
  const root: Shape = {
    tag: "svg", attrs: { xmlns: "http://www.w3.org/2000/svg", viewBox: [x, y, width, height].join(" "), width: width * maxDisplayScale, height: height * maxDisplayScale, role: "img", "aria-label": options.title, ...(layout.phone && { "data-portrait": "" }), "font-family": "var(--st-font-sans, system-ui, sans-serif)", "text-rendering": "geometricPrecision" },
    children: [{ tag: "title", attrs: {}, content: options.title }, ...body],
  };
  const ignored = drawn.filter(({ id }) => {
    const stored = storedSizes.get(id);
    const rect = plan.boxes.get(id)!;
    return stored && (sizeDiffers(stored.authored, rect) || sizeDiffers(stored.pinned, rect));
  }).map(({ id }) => id);
  return {
    root, width, height, maxDisplayScale, containers, commands: [], ...(legend && { legend }),
    ...(ignored.length && { diagnostics: [{
      code: "card-size-ignored", severity: "warning", cards: ignored,
      message: (languageOf(options.locale) === "fr" ? "Dimensions de carte ignorées pour " : "Ignored card dimensions for ") + ignored.join(", ") + ".",
    }] as const }),
    facts: {
      boxes: [
        ...drawn.map((item) => ({ id: item.id, type: item.type, rect: plan.boxes.get(item.id)!, outline: plans.get(item.id)!.outline, ...(isOpen(item) && { headerSide: headerSide(item.id) }), container: isOpen(item), folded: collapsed.has(item.id), toggle: plans.get(item.id)!.toggle !== undefined, strip: !isOpen(item) && stretched(item), parents: parentsOf(item.id) })),
        ...[...hung].flatMap(([id, boxes]) => { const host = plan.boxes.get(id)!; return [...boxes].map(([part, box]) => ({ id: part, type: "component", rect: { ...box, x: box.x + host.x, y: box.y + host.y }, outline: "rect", container: false, folded: false, toggle: false, parents: parentsOf(id), hung: id })); }),
      ],
      links: visible.filter((link) => routed.has(link.id)).map((link) => {
        const route = routed.get(link.id)!;
        const markedBends = route.points.some(point => point[authoredBend] !== undefined);
        const bendIndices = options.editable && markedBends ? route.points.map(point => point[authoredBend] ?? -1) : undefined;
        const points = markedBends ? route.points.map(({ x, y }) => ({ x, y })) : route.points;
        return { id: link.id, from: link.from, to: link.to, points,
          ...(bendIndices && { bendIndices }),
          ...(link.authored && { originals: link.authored.originals,
            headBoxes: arrows.get(link.id)?.heads.flatMap(shape => headBounds(shape)) ?? [],
            ...(link.authored.member !== undefined && { member: link.authored.member }) }),
          ...(plan.joins?.has(link.id) ? { joined: true } : {}),
          ...(route.label ? { label: { ...route.label, text: link.label! } } : {}) };
      }),
      texts: texts.map(({ id, box, side }) => ({ id, box, side })),
      headings: titles, repaired,
      lifelines: plan.guides.some((guide) => guide.role === "lifeline"),
    },
  };
}

function guideBox(guide: LayoutPlan["guides"][number]): Rect[] {
  switch (guide.role) {
    case "dot": return [{ x: guide.at.x - 13, y: guide.at.y - 13, width: 26, height: 26 }];
    case "initial": case "final": return [{ x: guide.at.x - 21, y: guide.at.y - 21, width: 42, height: 42 }];
    case "activation": case "band": case "phase": return [guide.rect];
    case "text": { const width = guide.text.length * guide.size * 0.56; return [{ x: guide.anchor === "start" ? guide.at.x : guide.anchor === "end" ? guide.at.x - width : guide.at.x - width / 2, y: guide.at.y - guide.size, width, height: guide.size * 1.3 }]; }
    case "legend": return [];
    default: return [{ x: Math.min(guide.from.x, guide.to.x), y: Math.min(guide.from.y, guide.to.y), width: Math.abs(guide.to.x - guide.from.x), height: Math.abs(guide.to.y - guide.from.y) }];
  }
}
