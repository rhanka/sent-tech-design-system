import type { LayoutInput, LayoutPlan, Rect, Vec } from "../model.js";

const axes = [["x", "width"], ["y", "height"]] as const;
type Axis = typeof axes[number];
type Insertion = { at: number; length: number };

/** Open space for connector labels and grouping headings without changing
 * authored coordinates. Container edges and bends follow the cuts in the drawing. */
export function spaceEditableLinks(plan: LayoutPlan, input: LayoutInput, groupingHeader?: number): LayoutPlan {
  const leaves = input.graph.cards.filter(card => !card.container).flatMap(card => {
    const box = plan.boxes.get(card.id);
    return box ? [box] : [];
  });
  const cuts = ([axis, size]: Axis) => {
    const gaps: Insertion[] = [];
    let end = -Infinity;
    for (const box of [...leaves].sort((a, b) => a[axis] - b[axis])) {
      if (box[axis] > end && Number.isFinite(end)) gaps.push({ at: (end + box[axis]) / 2, length: 0 });
      end = Math.max(end, box[axis] + box[size]);
    }
    return gaps;
  };
  const [columns, rows] = axes.map(cuts) as [Insertion[], Insertion[]];
  const frames = input.graph.cards.filter(card => card.container);
  const laneTops = input.gap === 0 ? frames.filter(card => card.type === "lane")
    .flatMap(card => plan.boxes.get(card.id)?.y ?? []).sort((a, b) => a - b) : [];
  const extraRows = new Map<number, number>();
  const reserveRow = (at: number, length: number) => {
    if (length > 0) extraRows.set(at, Math.max(extraRows.get(at) ?? 0, length));
  };
  for (const link of [...input.graph.links, ...plan.drawingLinks ?? []]) {
    const a = plan.boxes.get(link.from), b = plan.boxes.get(link.to);
    if (!link.label || !a || !b) continue;
    const label = input.labelSize(link);
    const reserve = ([axis, size]: Axis, gaps: Insertion[]) => {
      const low = Math.min(a[axis] + a[size], b[axis] + b[size]), high = Math.max(a[axis], b[axis]);
      if (high <= low) return;
      const gap = gaps.find(gap => gap.at > low && gap.at < high);
      // Two ends plus the router stubs need room beyond the painted pill.
      if (!gap) return;
      gap.length = Math.max(gap.length, label[size] + 84 - (high - low));
      if (axis === "y") {
        const crossed = laneTops.filter(boundary => boundary > low && boundary < high);
        const above = a.y < b.y;
        const boundary = above ? crossed[0] : crossed.at(-1);
        // Place the extra room on the source side of the shared border.
        if (boundary !== undefined) {
          const room = above ? boundary - low : high - boundary;
          reserveRow((boundary + (above ? low : high)) / 2, label.height + 30 - room);
        }
      }
    };
    reserve(axes[0], columns);
    reserve(axes[1], rows);
  }
  if (groupingHeader !== undefined) for (const frame of frames) {
    const box = plan.boxes.get(frame.id);
    if (!box || plan.headers?.get(frame.id) === "left") continue;
    const children = input.graph.cards.filter(card => card.parent === frame.id);
    const first = Math.min(...children.map(card => plan.boxes.get(card.id)?.y ?? Infinity));
    reserveRow(first - 0.5, groupingHeader - (first - box.y));
  }
  for (const [at, length] of extraRows) rows.push({ at, length });
  if (!columns.some(cut => cut.length) && !rows.some(cut => cut.length)) return plan;
  const shift = (value: number, gaps: Insertion[]) => value + gaps.reduce((sum, cut) => sum + (cut.at < value ? cut.length : 0), 0);
  const point = (p: Vec) => ({ ...p, x: shift(p.x, columns), y: shift(p.y, rows) });
  const rect = (box: Rect) => {
    const start = point(box), end = point({ x: box.x + box.width, y: box.y + box.height });
    return { ...start, width: end.x - start.x, height: end.y - start.y };
  };
  const frameIds = new Set(frames.map(card => card.id));
  const boxes = new Map([...plan.boxes].map(([id, box]) => [id, frameIds.has(id) ? rect(box) : { ...box, ...point(box) }]));
  const routes = plan.routes && new Map([...plan.routes].map(([id, route]) => [id, route.map(point)]));
  const labels = plan.labels && new Map([...plan.labels].map(([id, seat]) => [id, point(seat)]));
  const fixedLabels = plan.fixedLabels && new Map([...plan.fixedLabels].map(([id, box]) => [id, { ...box, ...point(box) }]));
  const gates = plan.gates && new Map([...plan.gates].map(([id, x]) => [id, shift(x, columns)]));
  const guides = plan.guides.map(guide => "rect" in guide ? { ...guide, rect: rect(guide.rect) }
    : "at" in guide ? { ...guide, at: point(guide.at) }
    : { ...guide, from: point(guide.from), to: point(guide.to) });
  return { ...plan, boxes, guides, ...(routes && { routes }), ...(labels && { labels }),
    ...(fixedLabels && { fixedLabels }), ...(gates && { gates }) };
}
