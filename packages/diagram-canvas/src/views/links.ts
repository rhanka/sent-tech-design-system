import { manhattanDistance, segmentDistance } from "../geometry.js";
// Every link of a drawing that a layout did not route: the engine router first, then the rules a
// router of the engine does not have yet. Boxes, borders and labels only: no type, no notation.
//   1. a full-width strip (closed pool, folded lane) is met straight, in front of the other card;
//   2. a link never crosses a card, its own attached components included, and never leaves the
//      container that holds both its ends;
//   3. two links never share a tip from two directions, nor run on top of each other;
//   4. a link never runs along the border of a container;
//   5. a label stays on its line, clear of cards, borders, other labels and other lines.
import type { ArrowPlan, LayoutPlan, Link, NotationAdapter, Rect, Shape, Size, Vec } from "./model.js";
import { dock, engineRoutes, seatLabel } from "./route.js";
import { fileLabel } from "./fileLabel.js";
import { labelSize, labelWordWidth, tightest } from "./text.js";

export interface Seat { readonly fallback?: true; readonly box: Rect; readonly lines: readonly string[] }
export interface Route { readonly points: readonly Vec[]; readonly label?: Seat | undefined }
export interface Node {
  readonly id: string; readonly rect: Rect; readonly outline: "rect" | "ellipse" | "diamond";
  readonly open: boolean; readonly parents: readonly string[]; readonly parent?: string | undefined;
  /** Full width of the drawing: a closed pool, a folded lane. */
  readonly strip: boolean;
  /** Rows and columns of a process: a link may pass over them. */
  readonly band: boolean;
  /** Free space a small round shape keeps around it. */
  readonly halo: number;
}
export interface LinkInput {
  readonly onConnector?: boolean;
  readonly adapter: NotationAdapter;
  readonly contiguous?: boolean;
  readonly plan: LayoutPlan; readonly links: readonly Link[]; readonly text: number;
  readonly nodes: readonly Node[];
  /** Outside titles positioned by the file. */
  readonly captions?: readonly Rect[];
  /** Header of each open container, and the width its title takes. */
  readonly headers: readonly Rect[]; readonly titles: readonly { readonly owner: string; readonly rect: Rect }[];
  /** Components attached to a card. They belong to it and hide what passes behind. */
  readonly hung: readonly { readonly host: string; readonly rect: Rect }[];
}
export interface LinkOutput {
  readonly routes: ReadonlyMap<string, Route>;
  readonly repaired: readonly string[];
  readonly arrows: ReadonlyMap<string, ArrowPlan>;
}

// All head primitives use absolute world coordinates: circles, polygons,
// polylines and straight M/L paths. Include each stroke and both ends of
// a relation, even when several relations share the same head layer.
export function headBounds(shape: Shape, inherited = 0): Rect[] {
  const { attrs, children, tag } = shape;
  // ERD markers specify a theme variable with a numeric fallback.
  const parsed = Number(String(attrs["stroke-width"] ?? inherited).replace(/^var\([^,]+,\s*([\d.]+)\)$/, "$1"));
  const stroke = Number.isFinite(parsed) ? parsed : inherited || 1;
  if (children) return children.flatMap(child => headBounds(child, stroke));
  if (tag === "circle") {
    const r = Number(attrs.r) + stroke / 2;
    return [{ x: Number(attrs.cx) - r, y: Number(attrs.cy) - r, width: 2 * r, height: 2 * r }];
  }
  if (tag === "rect") return [{ x: Number(attrs.x ?? 0) - stroke / 2, y: Number(attrs.y ?? 0) - stroke / 2,
    width: Number(attrs.width) + stroke, height: Number(attrs.height) + stroke }];
  const coordinates = tag === "line" ? [attrs.x1 ?? 0, attrs.y1 ?? 0, attrs.x2 ?? 0, attrs.y2 ?? 0].join(" ") : attrs.points ?? attrs.d;
  const values = String(coordinates).match(/-?\d+(?:\.\d+)?(?:e[+-]?\d+)?/gi)?.map(Number);
  if (!values?.length) return [];
  const xs = values.filter((_, i) => i % 2 === 0), ys = values.filter((_, i) => i % 2 === 1);
  const x = Math.min(...xs), y = Math.min(...ys);
  return [{ x: x - stroke / 2, y: y - stroke / 2, width: Math.max(...xs) - x + stroke, height: Math.max(...ys) - y + stroke }];
}

export const overlaps = (a: Rect, b: Rect, pad = 0) => a.x < b.x + b.width + pad && b.x < a.x + a.width + pad && a.y < b.y + b.height + pad && b.y < a.y + a.height + pad;
export const crosses = (points: readonly Vec[], r: Rect, pad = 0) => points.some((q, i) => {
  if (i === 0) return false;
  const p = points[i - 1]!;
  return Math.min(p.x, q.x) < r.x + r.width + pad && Math.max(p.x, q.x) > r.x - pad && Math.min(p.y, q.y) < r.y + r.height + pad && Math.max(p.y, q.y) > r.y - pad;
});
const within = (inner: Rect, outer: Rect, pad = 0) => inner.x >= outer.x + pad && inner.y >= outer.y + pad && inner.x + inner.width <= outer.x + outer.width - pad && inner.y + inner.height <= outer.y + outer.height - pad;
const point = (p: Vec): Rect => ({ x: p.x, y: p.y, width: 0, height: 0 });
const SIDE_PORT_INSET = 16, SIDE_PORT_PITCH = 30;
export const sidePortHeight = (count: number) => 2 * SIDE_PORT_INSET + (count - 1) * SIDE_PORT_PITCH;
/** Length two parallel segments share, side by side closer than `near`. */
function shared(a: readonly Vec[], b: readonly Vec[], near = 9): number {
  let sum = 0;
  for (let i = 1; i < a.length; i += 1) for (let j = 1; j < b.length; j += 1) {
    const p = a[i - 1]!, q = a[i]!, u = b[j - 1]!, v = b[j]!;
    for (const [k, l] of [["x", "y"], ["y", "x"]] as const) {
      if (Math.abs(p[k] - q[k]) > 0.5 || Math.abs(u[k] - v[k]) > 0.5 || Math.abs(p[k] - u[k]) > near) continue;
      sum += Math.max(0, Math.min(Math.max(p[l], q[l]), Math.max(u[l], v[l])) - Math.max(Math.min(p[l], q[l]), Math.min(u[l], v[l])));
    }
  }
  return sum;
}
const tidy = (points: readonly Vec[]): Vec[] => {
  const out: Vec[] = [];
  for (const p of points) {
    const a = out.at(-2), b = out.at(-1);
    if (b && Math.abs(b.x - p.x) < 0.5 && Math.abs(b.y - p.y) < 0.5) continue;
    if (a && b && ((Math.abs(a.x - b.x) < 0.5 && Math.abs(b.x - p.x) < 0.5) || (Math.abs(a.y - b.y) < 0.5 && Math.abs(b.y - p.y) < 0.5))) out.pop();
    out.push({ x: p.x, y: p.y });
  }
  return out;
};

export function routeLinks(input: LinkInput): LinkOutput {
  const { plan, links, text, nodes, headers, titles, hung } = input;
  const at = new Map(nodes.map((node) => [node.id, node]));
  const routes = new Map<string, Route>();
  const sizeOf = (link: Link): (Size & { readonly lines: readonly string[] }) | undefined =>
    link.label && (input.onConnector || !plan.plain?.has(link.id)) ? labelSize(link.label, text) : undefined;
  const fixedLabels = plan.fixedLabels;
  const byId = new Map(links.map((link) => [link.id, link]));
  const set = (link: Link, points: readonly Vec[], box?: Rect) => {
    const size = sizeOf(link);
    if (!size) { routes.set(link.id, { points }); return; }
    const authored = fixedLabels?.get(link.id);
    if (authored) { routes.set(link.id, { points, label: { box: authored, lines: size.lines } }); return; }
    // A router seat can describe one line even when the measured title wraps,
    // or offer less room than the widest word.
    // Keep its centre on the path and use the actual pill in clearance tests.
    const seat = input.onConnector ? seatLabel(tidy(points), size, true) : box && ((input.contiguous && size.lines.length > 1) || box.width < labelWordWidth(link.label!, text))
      ? { x: box.x + (box.width - size.width) / 2, y: box.y + (box.height - size.height) / 2, width: size.width, height: size.height }
      : box ?? seatLabel(points, size);
    routes.set(link.id, { points, label: { box: seat, lines: size.lines } });
  };
  const docked = (link: Link, points: readonly Vec[]) => { const a = at.get(link.from)!, b = at.get(link.to)!; return dock(dock(points, a.rect, a.outline, "start"), b.rect, b.outline, "end"); };

  // ---- the routes of the layout
  const owned = new Set<string>();
  for (const link of links) {
    const points = plan.routes?.get(link.id);
    if (!points) continue;
    const seat = plan.labels?.get(link.id), size = sizeOf(link);
    set(link, points, seat && size ? { x: seat.x - size.width / 2, y: seat.y - size.height / 2, width: size.width, height: size.height } : undefined);
    owned.add(link.id);
  }

  // ---- the engine router
  const strips = nodes.filter((node) => node.strip), strip = (id: string) => at.get(id)!.strip;
  const leaves = nodes.filter((node) => !node.open && !node.strip), open = nodes.filter((node) => node.open);
  const solid = [...leaves.map((node) => ({ id: node.id, rect: node.rect })), ...titles.map((title) => ({ id: `${title.owner} `, rect: title.rect }))];
  const frameEnd = (link: Link) => input.adapter.id !== "bpmn" && plan.zones && (at.get(link.from)!.open || at.get(link.to)!.open);
  const ask = (wanted: readonly Link[]) => {
    // A frame remains a zone for the engine. Links ending on it use the
    // local router so its children still have a valid parent.
    wanted = wanted.filter(link => !frameEnd(link));
    if (wanted.length === 0) return;
    const ends = new Set(wanted.flatMap((link) => [link.from, link.to]));
    const gate = (link: Link, id: string) => (strip(id) ? `${id}|${link.id}` : id);
    // A strip opens in front of the card it is linked to; the rest of it is closed to the router.
    const gates = wanted.flatMap((link) => ([[link.from, link.to], [link.to, link.from]] as const).filter(([id]) => strip(id)).map(([id, other]) => {
      const box = at.get(id)!.rect, far = at.get(other)!.rect, x = plan.gates?.get(link.id) ?? (strip(other) ? box.x + box.width * 0.62 : far.x + far.width / 2);
      return { id: gate(link, id), strip: id, rect: { x: x - 40, y: box.y < far.y ? box.y + box.height - 10 : box.y, width: 80, height: 10 } };
    }));
    const closed = strips.flatMap(({ id, rect: box }) => {
      const mine = gates.filter((item) => item.strip === id).map((item) => item.rect).sort((a, b) => a.x - b.x), out: Rect[] = [];
      let x = box.x;
      for (const rect of mine) { if (rect.x - 34 > x) out.push({ x, y: box.y, width: rect.x - 34 - x, height: box.height }); x = Math.max(x, rect.x + rect.width + 34); }
      if (box.x + box.width > x) out.push({ x, y: box.y, width: box.x + box.width - x, height: box.height });
      return out;
    });
    // The router keeps a stub in front of each side: a junction is too small for that, it gets a wider seat.
    const seat = ({ rect, halo }: Node): Rect => ({ x: rect.x - halo, y: rect.y - halo, width: rect.width + 2 * halo, height: rect.height + 2 * halo });
    const found = engineRoutes({
      boxes: [...gates.map(({ id, rect }) => ({ id, rect })), ...nodes.filter((node) => !node.strip && (!node.open || ends.has(node.id))).map((node) => ({ id: node.id, rect: seat(node), ...(plan.zones && node.parent && at.has(node.parent) ? { zone: node.parent } : {}) }))],
      zones: plan.zones ? open.filter((node) => !ends.has(node.id)).map((node) => ({ id: node.id, rect: node.rect, zone: node.parent })) : [],
      obstacles: [...(plan.zones ? [] : headers), ...closed],
      links: wanted.map((link) => ({ id: link.id, from: gate(link, link.from), to: gate(link, link.to), ...(link.label ? { label: link.label } : {}) })),
    }, text);
    for (const link of wanted) {
      const route = found.get(link.id);
      if (!route) continue;
      // The router may put the label of a bundle on another link: a link only takes its own words.
      const mine = route.label && link.label && route.label.lines.join(" ").replace(/\s+/g, "") === link.label.replace(/\s+/g, "") ? route.label.box : undefined;
      set(link, docked(link, route.points), mine);
    }
  };
  const straight = (link: Link) => strip(link.from) || strip(link.to);
  ask(links.filter((link) => !routes.has(link.id) && !straight(link)));

  // ---- what the router does not know: a price for each fault, and a few plain shapes to do better
  const holds = (node: Node, id: string) => node.id === id || at.get(id)!.parents.includes(node.id);
  const price = (link: Link, points: readonly Vec[]): number => {
    const a = at.get(link.from)!, b = at.get(link.to)!;
    let sum = 0;
    for (const node of leaves) if (node !== a && node !== b && crosses(points, node.rect, 3)) sum += 100;
    for (const item of hung) if (crosses(points, item.rect, -2)) sum += 100;
    for (const node of [a, b]) if (!node.open && points.length > 2 && crosses(node === a ? points.slice(1) : points.slice(0, -1), node.rect, -2)) sum += 60;
    for (const node of open) {
      const inA = holds(node, link.from), inB = holds(node, link.to), end = node === a || node === b;
      if (!inA && !inB) { if (!node.band && crosses(points, node.rect, -1)) sum += 60; }
      else if (inA && inB && !end) { if (points.some((p) => !within(point(p), node.rect, -1))) sum += 40; }
      if (!end) { const { x, y, width, height } = node.rect; for (const [from, to] of [[{ x, y }, { x: x + width, y }], [{ x, y: y + height }, { x: x + width, y: y + height }], [{ x, y }, { x, y: y + height }], [{ x: x + width, y }, { x: x + width, y: y + height }]] as const) if (shared(points, [from, to], 18) > 40) sum += 14; }
    }
    for (const title of titles) if (title.owner !== link.from && title.owner !== link.to && crosses(points, title.rect)) sum += input.onConnector ? 70 : 12;
    if (input.onConnector) for (const header of headers) if (crosses(points, header)) sum += 50;
    for (const [id, route] of routes) {
      if (id === link.id) continue;
      const other = byId.get(id)!, family = other.type === link.type && (other.from === link.from || other.to === link.to);
      const crowFeet = !!(link.ends && other.ends);
      const both = shared(points, route.points);
      if (both > 12) sum += family ? 6 : 30;
      for (const [p, mine] of [[points[0]!, link.from], [points.at(-1)!, link.to]] as const) for (const [q, theirs] of [[route.points[0]!, other.from], [route.points.at(-1)!, other.to]] as const)
        if (mine === theirs) {
          const distance = segmentDistance(p, q);
          // Crow's feet occupy distinct ports even for links from the same table.
          if (crowFeet && distance < 16) sum += 48;
          else if (!family && distance < 10) sum += 16;
        }
      if (route.label && crosses(points, route.label.box, 1)) sum += 12;
    }
    const size = sizeOf(link);
    if (size && !points.some((q, i) => { if (i === 0) return false; const p = points[i - 1]!; return manhattanDistance(p, q) > (Math.abs(p.y - q.y) < 0.5 ? size.width : size.height) + 26; })) sum += 10;
    // Plain shapes first: at most two turns, no tiny step.
    sum += Math.max(0, points.length - 4) * 5;
    if (points.length > 2) points.forEach((q, i) => { if (i > 0 && manhattanDistance(q, points[i - 1]!) < 16) sum += 9; });
    // The middle of a side first.
    for (const [node, p] of [[a, points[0]!], [b, points.at(-1)!]] as const) { const { x, y, width, height } = node.rect, side = p.x <= x + 1 || p.x >= x + width - 1; sum += 3 * (side ? Math.abs(p.y - y - height / 2) / height : Math.abs(p.x - x - width / 2) / width); }
    return sum + (points.length - 2) * 1.2 + points.reduce((length, q, i) => length + (i === 0 ? 0 : manhattanDistance(q, points[i - 1]!)), 0) / 2500;
  };
  const shapes = (link: Link, outer = 0): Vec[][] => {
    const s = at.get(link.from)!, t = at.get(link.to)!, a = s.rect, b = t.rect, out: Vec[][] = [];
    const parts = (node: Node) => node.outline !== "rect" ? [0.5] : link.ends ? [0.5, 0.3, 0.7, 0.15, 0.85] : [0.5, 0.3, 0.7];
    const ax = parts(s).map((p) => a.x + a.width * p), ay = parts(s).map((p) => a.y + a.height * p), bx = parts(t).map((p) => b.x + b.width * p), by = parts(t).map((p) => b.y + b.height * p);
    const r = (q: Rect) => q.x + q.width, d = (q: Rect) => q.y + q.height;
    const between = (low: number, high: number) => { const list = [0.5, 0.35, 0.65].map((p) => low + (high - low) * p); for (const edge of [30, 46, 64, 84]) list.push(low + edge, high - edge); return list.filter((v) => v > low + 22 && v < high - 26); };
    for (const [child, frame] of [[s, t], [t, s]] as const) {
      if (!frameEnd(link) || !child.parents.includes(frame.id)) continue;
      const y = child.rect.y + child.rect.height / 2;
      out.push([{ x: child.rect.x, y }, { x: frame.rect.x, y }],
        [{ x: r(child.rect), y }, { x: r(frame.rect), y }]);
      const x = child.rect.x + child.rect.width / 2;
      out.push([{ x, y: d(child.rect) }, { x, y: d(frame.rect) }],
        [{ x, y: child.rect.y }, { x, y: frame.rect.y }]);
      return child === s ? out : out.map(points => points.reverse());
    }
    // side to side, straight or with one channel
    for (const y0 of ay) for (const y1 of by) {
      for (const [x0, x1] of [[r(a), b.x], [a.x, r(b)]] as const) { const ahead = x0 === r(a) ? x1 > x0 : x1 < x0; if (!ahead) continue; if (Math.abs(y0 - y1) < 1) out.push([{ x: x0, y: y0 }, { x: x1, y: y1 }]); for (const x of between(Math.min(x0, x1), Math.max(x0, x1))) out.push([{ x: x0, y: y0 }, { x, y: y0 }, { x, y: y1 }, { x: x1, y: y1 }]); }
      for (const out0 of outer ? [outer] : [30, 46, 64, 90]) { const right = Math.max(r(a), r(b)) + out0, left = Math.min(a.x, b.x) - out0; out.push([{ x: r(a), y: y0 }, { x: right, y: y0 }, { x: right, y: y1 }, { x: r(b), y: y1 }], [{ x: a.x, y: y0 }, { x: left, y: y0 }, { x: left, y: y1 }, { x: b.x, y: y1 }]); }
    }
    for (const x0 of ax) for (const x1 of bx) {
      for (const [y0, y1] of [[d(a), b.y], [a.y, d(b)]] as const) { const ahead = y0 === d(a) ? y1 > y0 : y1 < y0; if (!ahead) continue; if (Math.abs(x0 - x1) < 1) out.push([{ x: x0, y: y0 }, { x: x1, y: y1 }]); for (const y of between(Math.min(y0, y1), Math.max(y0, y1))) out.push([{ x: x0, y: y0 }, { x: x0, y }, { x: x1, y }, { x: x1, y: y1 }]); }
      for (const out0 of outer ? [outer] : [30, 46, 64, 90]) { const low = Math.max(d(a), d(b)) + out0, high = Math.min(a.y, b.y) - out0; out.push([{ x: x0, y: d(a) }, { x: x0, y: low }, { x: x1, y: low }, { x: x1, y: d(b) }], [{ x: x0, y: a.y }, { x: x0, y: high }, { x: x1, y: high }, { x: x1, y: b.y }]); }
    }
    // one turn
    for (const y0 of ay) for (const x1 of bx) for (const [x0, y1] of [[r(a), b.y], [r(a), d(b)], [a.x, b.y], [a.x, d(b)]] as const) if ((x0 === r(a) ? x1 > x0 + 24 : x1 < x0 - 24) && (y1 === b.y ? y1 > y0 + 26 : y1 < y0 - 26)) out.push([{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }]);
    for (const x0 of ax) for (const y1 of by) for (const [y0, x1] of [[d(a), b.x], [d(a), r(b)], [a.y, b.x], [a.y, r(b)]] as const) if ((y0 === d(a) ? y1 > y0 + 24 : y1 < y0 - 24) && (x1 === b.x ? x1 > x0 + 26 : x1 < x0 - 26)) out.push([{ x: x0, y: y0 }, { x: x0, y: y1 }, { x: x1, y: y1 }]);
    return out;
  };
  for (const link of links) {
    if (!frameEnd(link) || routes.has(link.id)) continue;
    let best: Vec[] | undefined, cost = Infinity;
    for (const points of shapes(link)) {
      const score = price(link, points);
      if (score < cost) { best = points; cost = score; }
    }
    if (best) set(link, docked(link, tidy(best)));
  }
  const repaired: string[] = [];
  for (let round = 0; round < 2; round += 1) for (const link of links) {
    const route = routes.get(link.id);
    if (!route || owned.has(link.id) || straight(link) || link.from === link.to) continue;
    const now = price(link, route.points);
    if (now < 12 && (!input.onConnector || route.points.length <= 2)) continue;
    let best = { cost: now - (input.onConnector ? 0.2 : 6), points: undefined as Vec[] | undefined };
    for (const points of shapes(link)) { const cost = price(link, points); if (cost < best.cost) best = { cost, points }; }
    if (best.points) { set(link, docked(link, tidy(best.points))); if (!repaired.includes(link.id)) repaired.push(link.id); }
  }

  // ---- strips: straight in front of the other card, else one turn beside the card that hides it
  const taken: { x: number; low: number; high: number; half: number }[] = [];
  for (const link of links) {
    if (routes.has(link.id) || !straight(link)) continue;
    const own = strip(link.from) ? link.from : link.to, other = own === link.from ? link.to : link.from, both = strip(other);
    const a = at.get(own)!.rect, far = at.get(other)!, b = far.rect, above = a.y < b.y, size = sizeOf(link);
    const cx = both ? plan.gates?.get(link.id) ?? a.x + a.width * 0.5 : b.x + b.width / 2;
    const from = above ? a.y + a.height : a.y, to = above ? b.y : b.y + b.height, low = Math.min(from, to), high = Math.max(from, to);
    const labels = [...routes.values()].flatMap((route) => (route.label ? [route.label.box] : [])), short = high - low < 4 * (size?.height ?? 34);
    const blocked = (x: number, y0: number, y1: number) => { const lane = { x: x - 12, y: y0, width: 24, height: y1 - y0 };
      return solid.some((item) => item.id !== other && overlaps(item.rect, lane)) || hung.some((item) => overlaps(item.rect, lane)) || labels.some((box) => overlaps(box, lane, -4))
        || taken.some((known) => known.low < y1 && known.high > y0 && Math.abs(known.x - x) < (short && size ? known.half + size.width / 2 + 4 : 20)); };
    const keep = (points: Vec[], x: number) => { taken.push({ x, low, high, half: (size?.width ?? 0) / 2 }); set(link, docked(link, link.from === own ? points : points.reverse())); };
    const steps = both ? [0, ...[60, 120, 180, 260, 340, 420, 520].flatMap((d) => [-d, d])] : far.outline === "rect" ? [0, 0.16, -0.16, 0.3, -0.3, 0.38, -0.38].map((part) => part * b.width) : [0];
    const step = steps.find((value) => cx + value > a.x + 20 && cx + value < a.x + a.width - 20 && !blocked(cx + value, low, high));
    if (step !== undefined) { keep([{ x: cx + step, y: from }, { x: cx + step, y: to }], cx + step); continue; }
    if (both) { keep([{ x: cx, y: from }, { x: cx, y: to }], cx); continue; }
    // What hangs under the card hides its lower side: the link takes a free side instead.
    if (!above && hung.some((item) => item.host === other)) {
      const cy = b.y + b.height / 2, tips = [...routes.values()].flatMap((route) => [route.points[0]!, route.points.at(-1)!]);
      const side = [b.x + b.width, b.x].filter((x) => !tips.some((p) => Math.abs(p.x - x) < 6 && Math.abs(p.y - cy) < 14)).flatMap((x) => [42, 34, 56, 72].map((d) => ({ x, out: x === b.x ? x - d : x + d }))).find(({ out }) => !blocked(out, Math.min(cy, from), Math.max(cy, from)));
      if (side) { keep([{ x: side.out, y: from }, { x: side.out, y: cy }, { x: side.x, y: cy }], side.out); continue; }
    }
    const turn = above ? to - 34 : to + 34, half = b.width / 2 + far.halo;
    const beside = [42, 34, 50, 26, 62, 76, 92, 110, 140, 180, 230].flatMap((d) => [-half - d, half + d]).map((d) => cx + d).find((x) => x > a.x + 20 && x < a.x + a.width - 20 && !blocked(x, Math.min(from, turn), Math.max(from, turn))
      && !solid.some((item) => item.id !== other && overlaps(item.rect, { x: Math.min(x, cx) - 8, y: Math.min(turn, to) - 6, width: Math.abs(x - cx) + 16, height: 46 })));
    if (beside !== undefined) {
      const tips = [...routes.values()].flatMap((route) => [route.points[0]!, route.points.at(-1)!]).filter((p) => Math.abs(p.y - to) < 6);
      const tip = (far.outline === "rect" ? [0, 0.22, 0.36].map((part) => cx + Math.sign(beside - cx) * part * b.width) : [cx]).find((x) => !tips.some((p) => Math.abs(p.x - x) < 24)) ?? cx;
      keep([{ x: beside, y: from }, { x: beside, y: turn }, { x: tip, y: turn }, { x: tip, y: to }], beside);
    }
  }
  ask(links.filter((link) => !routes.has(link.id)));

  // ---- a link never runs along the border of an open container: it moves away with its label
  for (const [id, route] of routes) {
    if (plan.fixedRoutes?.has(id)) continue;
    const points = route.points.map((p) => ({ ...p }));
    let label = route.label, moved = false;
    for (let i = 1; i < points.length - 2; i += 1) {
      const p = points[i]!, q = points[i + 1]!, upright = Math.abs(p.x - q.x) < 0.5;
      if (!upright && Math.abs(p.y - q.y) > 0.5) continue;
      const here = upright ? p.x : p.y, low = upright ? Math.min(p.y, q.y) : Math.min(p.x, q.x), high = upright ? Math.max(p.y, q.y) : Math.max(p.x, q.x);
      for (const { rect: b } of open) {
        const edges = upright ? [b.x, b.x + b.width] : [b.y, b.y + b.height], from = upright ? b.y : b.x, to = upright ? b.y + b.height : b.x + b.width;
        const edge = edges.find((value) => Math.abs(value - here) < 20);
        if (edge === undefined || Math.min(high, to) - Math.max(low, from) < 40) continue;
        const out = edge === edges[0] ? -1 : 1;
        const next = [30 * out, 24 * out, 38 * out, -30 * out, -24 * out].map((step) => edge + step).find((value) => {
          const area = upright ? { x: value - 6, y: low, width: 12, height: high - low } : { x: low, y: value - 6, width: high - low, height: 12 };
          const line = upright ? [{ x: value, y: low }, { x: value, y: high }] : [{ x: low, y: value }, { x: high, y: value }];
          return !leaves.some((leaf) => overlaps(leaf.rect, area, 4)) && !titles.some((title) => overlaps(title.rect, area, 2)) && ![...routes].some(([key, known]) => key !== id && shared(line, known.points, 12) > 10);
        });
        if (next !== undefined) {
          if (label) { const c = upright ? label.box.x + label.box.width / 2 : label.box.y + label.box.height / 2; if (Math.abs(c - here) < 2) label = { ...label, box: upright ? { ...label.box, x: label.box.x + next - here } : { ...label.box, y: label.box.y + next - here } }; }
          if (upright) { p.x = next; q.x = next; } else { p.y = next; q.y = next; }
          moved = true;
        }
        break;
      }
    }
    if (moved) routes.set(id, { points, ...(label ? { label } : {}) });
  }

  // A shared edge leaves no route between two folded bands. Bring these
  // links around the outside, placing longer spans beyond shorter ones.
  if (input.contiguous) {
    const pairs = links.filter(link => !plan.fixedRoutes?.has(link.id) && strip(link.from) && strip(link.to));
    const centre = (id: string) => { const box = at.get(id)!.rect; return box.y + box.height / 2; };
    const span = (l: Link) => Math.abs(centre(l.from) - centre(l.to));
    const detours = pairs.filter(link => {
      const a = at.get(link.from)!.rect, b = at.get(link.to)!.rect;
      const size = sizeOf(link);
      const gap = Math.max(a.y, b.y) - Math.min(a.y + a.height, b.y + b.height);
      // A message reserves a circle, a hollow head and clearance at both ends.
      const ends = link.type === "message" || link.type === "return" ? 76 : 36;
      return gap < (size?.height ?? 0) + ends || strips.some(n => n.rect.y > Math.min(a.y, b.y) && n.rect.y < Math.max(a.y, b.y));
    }).sort((a, b) => span(a) - span(b));
    const tracks: Rect[] = [];
    const ports = new Map<string, ReadonlyMap<string, Vec>>();
    for (const { id, rect } of strips) {
      const up: Link[] = [], down: Link[] = [];
      for (const link of detours) if (link.from === id || link.to === id) {
        const other = link.from === id ? link.to : link.from;
        (centre(other) < centre(id) ? up : down).push(link);
      }
      // Inner tracks use the closest ports on an upper/lower pair.
      const incident = [...up, ...down.reverse()];
      if (incident.length > 1) ports.set(id, new Map(incident.map((link, i) => [link.id, {
        x: rect.x + rect.width, y: rect.y + (rect.height + (2 * i - incident.length + 1) * SIDE_PORT_PITCH) / 2,
      }])));
    }
    for (const link of detours) {
      const a = at.get(link.from)!.rect, b = at.get(link.to)!.rect;
      const down = a.y < b.y;
      const startPort = ports.get(link.from)?.get(link.id) ?? { x: a.x + a.width, y: a.y + a.height * (down ? 0.6 : 0.4) };
      const endPort = ports.get(link.to)?.get(link.id) ?? { x: b.x + b.width, y: b.y + b.height * (down ? 0.4 : 0.6) };
      const { y: y1 } = startPort, { y: y2 } = endPort;
      const top = Math.min(y1, y2), bottom = Math.max(y1, y2);
      const size = sizeOf(link);
      const width = size?.width ?? 24;
      const start = Math.max(...nodes.map(n => n.rect.x + n.rect.width)) + 42;
      const left = Math.max(start, ...tracks.filter(t => t.y < bottom && top < t.y + t.height).map(t => t.x + t.width + 24));
      tracks.push({ x: left, y: top, width, height: bottom - top });
      const x = left + width / 2;
      set(link, [startPort, { x, y: y1 }, { x, y: y2 }, endPort],
        size && { x: left, y: (y1 + y2 - size.height) / 2, width, height: size.height });
    }
  }

  const routedLinks = () => links.filter(link => routes.has(link.id)).map(link => ({
    link, points: routes.get(link.id)!.points,
    heads: plan.plain?.has(link.id) ? "none" as const : plan.joins?.has(link.id) ? "start" as const : undefined,
  }));
  // An engine fallback can enter a folded pool at a port already used by a
  // route to another participant. Compare the painted ends, including stroke.
  if (input.contiguous && strips.length) {
    const endsOf = (link: Link, points: readonly Vec[]) =>
      input.adapter.arrows([{ link, points }]).get(link.id)!.heads.flatMap(shape => headBounds(shape));
    const painted = new Map(routedLinks().map(({ link, points }) => [link.id, endsOf(link, points)]));
    const candidates = links.filter(link => !plan.fixedRoutes?.has(link.id) && straight(link) && routes.has(link.id));
    // Prefer keeping straight routes. A bent fallback can move its final leg.
    candidates.sort((a, b) => routes.get(b.id)!.points.length - routes.get(a.id)!.points.length);
    for (const link of candidates) for (const end of ["from", "to"] as const) {
      if (!strip(link[end])) continue;
      const route = routes.get(link.id)!;
      const otherHeads = [...painted].flatMap(([id, boxes]) => id === link.id ? [] : boxes);
      const reverse = end === "to";
      const points = reverse ? [...route.points].reverse() : [...route.points];
      const [port, stub, ...rest] = points;
      if (!port || !stub) continue;
      const own = painted.get(link.id)!;
      if (!own.some(box => overlaps(box, point(port), 32) && otherHeads.some(other => overlaps(box, other)))) continue;
      const rect = at.get(link[end])!.rect, vertical = Math.abs(stub.x - port.x) < 0.5;
      const axis = vertical ? "x" : "y", low = rect[axis] + SIDE_PORT_INSET;
      const high = rect[axis] + (vertical ? rect.width : rect.height) - SIDE_PORT_INSET;
      const shifts = [30, -30, 46, -46, 62, -62];
      for (const shift of shifts) {
        const pos = port[axis] + shift;
        if (pos < low || pos > high) continue;
        const tip = { ...port, [axis]: pos };
        const mid = { x: (port.x + stub.x) / 2, y: (port.y + stub.y) / 2 };
        const changed = rest.length ? [tip, { ...stub, [axis]: pos }, ...rest]
          : [tip, { ...mid, [axis]: pos }, mid, stub];
        const next = reverse ? changed.reverse() : changed;
        const ink = endsOf(link, next);
        if (ink.some(box => otherHeads.some(other => overlaps(box, other)))) continue;
        if (price(link, next) > price(link, route.points) + 12) continue;
        set(link, next);
        painted.set(link.id, ink);
        break;
      }
    }
  }

  // ---- labels: on their own line, in the first place that is free
  if (input.onConnector) for (const [id, route] of routes) {
    if (route.label && !fixedLabels?.has(id))
      routes.set(id, { ...route, label: { ...route.label, box: seatLabel(tidy(route.points), route.label.box, true) } });
  }
  let arrows = input.adapter.arrows(routedLinks());
  const paintedHeads = () => [...arrows.values()].flatMap(arrow => arrow.heads.flatMap(shape => headBounds(shape)));
  let heads = paintedHeads();
  const clearance = new Map(links.filter(link => link.label).map(link => [link.id, 12 + input.adapter.label(link).borderWidth / 2]));
  const grow = new Set(plan.grow);
  const bodies = [...solid.map((item) => item.rect), ...strips.map((node) => node.rect), ...hung.map((item) => item.rect),
    ...(input.onConnector ? headers : [])];
  if (fixedLabels?.size) {
    const obstacles = [...bodies, ...headers, ...heads, ...(input.captions ?? [])];
    for (const [id, route] of routes) {
      const anchor = fixedLabels.get(id);
      if (!anchor || !route.label) continue;
      const box = fileLabel(anchor, route.label.lines, text, obstacles);
      routes.set(id, { ...route, label: { ...route.label, box } });
      obstacles.push(box);
    }
  }
  const fault = (id: string, box: Rect, preferences = true): number => {
    if (heads.some(head => overlaps(head, box, clearance.get(id)))) return Infinity;
    let sum = 0;
    for (const rect of bodies) if (overlaps(rect, box, 5)) sum += input.onConnector ? 1000 : 40;
    for (const [key, known] of routes) {
      if (key === id) continue;
      if (known.label && overlaps(known.label.box, box, 6)) sum += 30;
      if (crosses(known.points, box, 3)) sum += 12;
    }
    // A spaced domain can give up some of its preferred padding without
    // the pill touching the frame. Contiguous lanes need the full margin.
    const framePad = preferences || input.contiguous ? 5 : input.adapter.label(byId.get(id)!).borderWidth / 2;
    const link = byId.get(id)!;
    const outside = strip(link.from) && strip(link.to);
    for (const node of open) {
      // The right edge of a growable lane follows the chosen label afterwards.
      const frame = grow.has(node.id) && !outside ? { ...node.rect, width: Infinity } : node.rect;
      if (overlaps(frame, box, framePad) && !within(box, frame, framePad)) sum += input.contiguous ? 60 : 5;
    }
    return sum;
  };
  const boundariesOf = (id: string, { width, height }: Size, a: Vec, b: Vec, preferences = true) => {
    const link = byId.get(id)!;
    const outside = strip(link.from) && strip(link.to);
    const cuts = new Set([0, 1]);
    const cut = (start: number, end: number, at: number) => {
      const t = (at - start) / (end - start);
      if (t > 0 && t < 1) cuts.add(t);
    };
    const boundaries = (r: Rect, pad: number, inside = false) => {
      const dx = (width / 2 + pad) * (inside ? -1 : 1);
      const dy = (height / 2 + pad) * (inside ? -1 : 1);
      cut(a.x, b.x, r.x - dx);
      cut(a.x, b.x, r.x + r.width + dx);
      cut(a.y, b.y, r.y - dy);
      cut(a.y, b.y, r.y + r.height + dy);
    };
    for (const r of heads) boundaries(r, clearance.get(id)!);
    for (const r of bodies) boundaries(r, 5);
    for (const node of open) {
      const frame = grow.has(node.id) && !outside ? { ...node.rect, width: Infinity } : node.rect;
      const pad = preferences || input.contiguous ? 5 : input.adapter.label(link).borderWidth / 2;
      boundaries(frame, pad);
      boundaries(frame, pad, true);
    }
    for (const [key, other] of routes) {
      if (key === id) continue;
      if (other.label) boundaries(other.label.box, 6);
      other.points.forEach((q, j) => {
        if (!j) return;
        const p = other.points[j - 1]!;
        boundaries({ x: Math.min(p.x, q.x), y: Math.min(p.y, q.y), width: Math.abs(p.x - q.x), height: Math.abs(p.y - q.y) }, 3);
      });
    }
    return [...cuts].sort((u, v) => u - v);
  };
  // On each interval the only varying part of the score is distance to
  // the midpoint. The best grid position is next to a boundary or the
  // midpoint. This avoids work proportional to the DI coordinate range.
  function preferred(id: string, box: Rect, a: Vec, b: Vec, count: number, low = 0, high = 1) {
    if (high < low) return [];
    if (!count || high === low) return [0.5];
    const indices = new Set<number>();
    for (const t of [0.5, low, high, ...boundariesOf(id, box, a, b)]) {
      const index = (t - low) * count / (high - low);
      for (const i of [Math.ceil(index) - 1, Math.floor(index), Math.ceil(index), Math.floor(index) + 1])
        if (i >= 0 && i <= count) indices.add(i);
    }
    return [...indices].sort((u, v) => u - v).map(i => i / count);
  }
  for (let round = 0; round < 3; round += 1) for (const [id, route] of routes) {
    if (!route.label || fixedLabels?.has(id)) continue;
    const original = route.label.box, now = fault(id, original);
    if (now === 0) continue;
    // A single-line router reservation can be wider than the available
    // space. Use the wrapped pill when it would cover a head.
    const size = now === Infinity && route.label.lines.length > 1 ? sizeOf(byId.get(id)!) : undefined;
    const box = size ? { x: original.x + (original.width - size.width) / 2, y: original.y + (original.height - size.height) / 2, width: size.width, height: size.height } : original;
    let best = { cost: (size ? fault(id, box) : now) - 0.5, box };
    route.points.forEach((q, i) => {
      if (i === 0) return;
      const p = route.points[i - 1]!, length = segmentDistance(q, p), upright = Math.abs(p.x - q.x) < 0.5, half = (upright ? box.height : box.width) / 2;
      let low = half + (i === 1 ? 12 : 6), high = length - half - (i === route.points.length - 1 ? 24 : 6);
      // Two end markers can leave a legal interval narrower than the search
      // step. Project their painted extents onto the segment before sampling.
      const axis = upright ? "y" : "x", cross = upright ? "x" : "y";
      const dir = Math.sign(q[axis] - p[axis]);
      const pad = clearance.get(id)! + 0.05;
      if (now === Infinity) for (const head of heads) {
        const transverse = upright ? head.width : head.height;
        if (p[cross] < head[cross] - pad || p[cross] > head[cross] + transverse + pad) continue;
        const extent = upright ? head.height : head.width;
        const start = (head[axis] - p[axis]) * dir - (dir < 0 ? extent : 0);
        const end = start + extent;
        if (start < pad + half && end > -pad) low = Math.max(low, end + half + pad);
        if (end > length - pad - half && start < length + pad) high = Math.min(high, start - half - pad);
      }
      if (high < low) return;
      const count = Math.floor((high - low) / 12);
      for (const fraction of preferred(id, box, p, q, count, low / length, high / length)) {
        const part = (low + (high - low) * fraction) / length;
        const seat = { ...box, x: p.x + (q.x - p.x) * part - box.width / 2, y: p.y + (q.y - p.y) * part - box.height / 2 };
        const cost = fault(id, seat) + Math.abs(part - 0.5) + (1 - Math.min(1, length / 2000));
        if (cost < best.cost) best = { cost, box: seat };
      }
    });
    // A pill may straddle an elbow while its centre stays on the link.
    // Check the remaining seats only when the straight spans were too short.
    if (best.cost === Infinity || (input.contiguous && best.cost >= 10)) {
      route.points.forEach((q, i) => {
        if (!i) return;
        const p = route.points[i - 1]!, count = Math.max(1, Math.ceil(segmentDistance(q, p) / 4));
        for (const part of preferred(id, box, p, q, count)) {
          const seat = { ...box, x: p.x + (q.x - p.x) * part - box.width / 2, y: p.y + (q.y - p.y) * part - box.height / 2 };
          const cost = fault(id, seat) + Math.abs(part - 0.5);
          if (cost < best.cost) best = { cost, box: seat };
        }
      });
    }
    if (best.box !== original) routes.set(id, { ...route, label: { ...route.label, box: best.box } });
  }
  // The preferred positions above preserve the usual drawing. For a
  // remaining conflict, partition every segment by the exact boundaries
  // of the collision tests. Inside each interval the result is constant.
  // Check boundaries too, since even a single tangent point can be legal.
  for (const [id, route] of routes) {
    if (!route.label || fixedLabels?.has(id) || fault(id, route.label.box, false) === 0) continue;
    const link = byId.get(id)!;
    const measured = sizeOf(link)!;
    const sizes = [{ ...route.label.box, lines: route.label.lines }, measured];
    // A single-line reservation can be too wide between two parallel
    // routes. Try a two-line pill before taking the label off its link.
    if (measured.lines.length === 1)
      sizes.push(labelSize(link.label!, text, tightest(link.label!, "edge-label", text, 2)));
    let seat: Seat | undefined;
    for (const size of sizes) {
      const { width, height } = size;
      for (let i = 1; i < route.points.length && !seat; i++) {
        const a = route.points[i - 1]!, b = route.points[i]!;
        const sorted = boundariesOf(id, size, a, b, false);
        for (const t of [...sorted.slice(1).map((u, j) => (sorted[j]! + u) / 2), ...sorted]) {
          const box = { x: a.x + (b.x - a.x) * t - width / 2, y: a.y + (b.y - a.y) * t - height / 2, width, height };
          if (fault(id, box, false) === 0) { seat = { box, lines: size.lines }; break; }
        }
      }
      if (seat) break;
    }
    if (seat) routes.set(id, { ...route, label: seat });
    else if (!input.onConnector) {
      // Keep the text visible above the drawing, including earlier fallbacks.
      const top = Math.min(...heads.map(r => r.y), ...bodies.map(r => r.y), ...open.map(n => n.rect.y),
        ...[...routes.values()].map(r => Math.min(r.label?.box.y ?? Infinity, ...r.points.map(p => p.y))));
      const box = { x: route.label.box.x, y: top - measured.height - clearance.get(id)! - 8, width: measured.width, height: measured.height };
      routes.set(id, { ...route, label: { ...route.label, box, fallback: true } });
    }
  }
  // A label can have room on a different part of its connector even when
  // every seat there crosses another link. Card clearance takes precedence.
  if (!input.onConnector) return { routes, repaired, arrows };
  const hitsBody = (box: Rect) => bodies.some(body => overlaps(body, box, 5));
  const coveredArea = (box: Rect) => bodies.reduce((area, body) =>
    area + Math.max(0, Math.min(box.x + box.width, body.x + body.width) - Math.max(box.x, body.x)) *
      Math.max(0, Math.min(box.y + box.height, body.y + body.height) - Math.max(box.y, body.y)), 0);
  for (const [id, route] of routes) {
    if (!route.label || fixedLabels?.has(id) || !hitsBody(route.label.box)) continue;
    const link = byId.get(id)!;
    const size = route.label.box;
    let best: { points: readonly Vec[]; box: Rect; cost: number } | undefined;
    const search = (points: readonly Vec[], routeCost: number, overlapLimit?: number) => {
      for (let i = 1; i < points.length; i++) {
        const a = points[i - 1]!, b = points[i]!;
        const cuts = boundariesOf(id, size, a, b, false);
        for (const t of cuts.slice(1).map((end, j) => (cuts[j]! + end) / 2)) {
          const box = { ...size, x: a.x + (b.x - a.x) * t - size.width / 2, y: a.y + (b.y - a.y) * t - size.height / 2 };
          if (overlapLimit === undefined && hitsBody(box)) continue;
          const collision = fault(id, box, false);
          if (!Number.isFinite(collision)) continue;
          const cost = overlapLimit === undefined ? routeCost + collision + Math.abs(t - 0.5) : coveredArea(box);
          if (overlapLimit !== undefined && cost >= overlapLimit) continue;
          if (Number.isFinite(cost) && (!best || cost < best.cost)) best = { points, box, cost };
        }
      }
    };
    search(route.points, 0);
    if (!best && !plan.fixedRoutes?.has(id)) {
      const outer = Math.max(size.width, size.height) + 90;
      for (const candidate of shapes(link, outer)) {
        const points = docked(link, tidy(candidate));
        search(points, price(link, points));
      }
    }
    // When a fixed span is shorter than the pill, use the position that
    // covers the smallest part of the cards while keeping the name on it.
    if (!best) search(route.points, 0, coveredArea(size));
    if (!best) continue;
    routes.set(id, { points: best.points, label: { ...route.label, box: best.box } });
    if (best.points !== route.points) {
      arrows = input.adapter.arrows(routedLinks());
      heads = paintedHeads();
    }
  }
  return { routes, repaired, arrows };
}
