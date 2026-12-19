/** Small, expanded lineage projection. The wire reader stays outside the painter. */
import { canonicalise } from "@sentropic/diagram-core";
import { checkRouteSpacing, type CheckedRoute } from "../layout/routeSpacing.js";
import { DIAGRAM_SCENE_SPACING as spacing } from "../layout/spacing.generated.js";
import type { Rect, Vec2 } from "../transform.js";
import { connectorDashArray } from "./connectorStyle.js";
import { ellipsizeErdText } from "./erd.js";
import { escapeXml } from "./xmlEscape.js";
import {
  ENTITY_CARD_GEOMETRY as metric, measureEntityCard, renderEntityCardSvg,
  type EntityCardInput, type EntityCardModel,
} from "./entityCard.js";

import { coverageStyles, type LineageCoverage } from "./lineageCoverage.js";
export { lineageCoverage, coverageStyles, type LineageCoverage } from "./lineageCoverage.js";
type Coverage = LineageCoverage[];

export interface LineageColumn {
  label: string;
  groups: { label: string; cards: { key: string; input: EntityCardInput; coverage?: Coverage }[] }[];
}
export interface DirectLink {
  from: string;
  to: string;
  match: "partial" | "candidate" | "conditional" | "interpreted" | "exact" | "unclassified";
  flow: boolean;
  remove: boolean;
  gaps: number[];
  coverage?: Coverage;
}
interface Card extends Rect {
  key: string;
  rank: number;
  model: EntityCardModel;
}
const pad = spacing.containerPadding;
const width = metric.lineageCardWidth;
const stride = width + spacing.gapMin;
const left = (rank: number) => pad + rank * stride;

function place(columns: LineageColumn[]) {
  const cards: Card[] = [];
  const headers: (Rect & { label: string; rank: number; level: boolean })[] = [];
  let bottom = 0;
  columns.forEach(({ label, groups }, rank) => {
    const x = left(rank);
    let y = pad;
    function heading(name: string, count: number, level: boolean) {
      const fitted = ellipsizeErdText(name, width - 90).line;
      headers.push({ x, y, width, height: metric.headerHeight, rank, level, label: `${fitted} · ${count}` });
      y += metric.headerHeight + pad;
    }
    heading(label, groups.reduce((n, g) => n + g.cards.length, 0), true);
    for (const group of groups) {
      heading(group.label, group.cards.length, false);
      for (const { key, input, coverage } of group.cards) {
        const model = measureEntityCard({ ...input, variant: "lineage", width, ...(coverage?.length ? {coverage} : {}) });
        cards.push({ key, rank, x, y, width, height: model.height, model });
        y += model.height + spacing.gapMinBlock;
      }
    }
    bottom = Math.max(bottom, y);
  });
  return { cards, headers, bottom };
}

export function lineageLinkPaint(distance: number, match: DirectLink["match"]) {
  const pattern = match === "interpreted" ? "dashed"
    : ["partial", "candidate", "conditional"].includes(match) ? "dotted" : "solid";
  return {
    distance: distance === 1 ? "adjacent" : distance > 1 ? "distant" : "same level",
    ink: distance === 1 ? "var(--st-semantic-border-interactive,#2563eb)" : "var(--st-semantic-text-secondary,#475569)",
    pattern, dash: connectorDashArray(pattern),
  };
}

// The bottom tracks cross only the declared intermediate ranks. Keep adjoining
// missing ranks together, in traversal order, with a single break per run.
function spans(ranks: number[], dir: number) {
  const runs: { start: number; end: number }[] = [];
  for (const rank of ranks) {
    const last = runs.at(-1);
    if (last && last.end + dir === rank) last.end = rank;
    else runs.push({ start: rank, end: rank });
  }
  return runs.map(({ start, end }) => ({
    x1: left(start) + (dir < 0 ? width : 0), x2: left(end) + (dir > 0 ? width : 0),
  }));
}

function route(plan: ReturnType<typeof place>, links: DirectLink[]) {
  const byKey = new Map(plan.cards.map(c => [c.key, c]));
  const accepted: CheckedRoute[] = [];
  const omitted: number[] = [];
  const rects = new Map<string, Rect>(byKey);
  const ports = new Map<string, number>();
  let bottom = plan.bottom;
  const routes = links.flatMap((link, ordinal) => {
    const a = byKey.get(link.from);
    const b = byKey.get(link.to);
    const id = String(ordinal + 1);
    const unresolved = !a || !b;
    const start = a ?? b;
    if (!start) { omitted.push(ordinal); return []; }
    const end = b ?? start;
    const delta = end.rank - start.rank;
    const dir = Math.sign(delta) || 1;
    const far = Math.abs(delta) > 1;
    const paint = lineageLinkPaint(Math.abs(delta), link.match);
    const gaps = spans(link.gaps, dir);
    const step = spacing.routeSpacing;
    for (let retry = 0; retry <= 1; retry++) {
      const used = new Map(ports);
      function dock(c: Card, side: number): Vec2 {
        const key = c.key + "/" + (far ? 0 : side);
        const offset = (used.get(key) ?? 0) + retry;
        used.set(key, offset + 1);
        if (far) return { x: c.x + width/2 + side * offset * step, y: c.y + c.height };
        return { x: c.x + (side > 0 ? width : 0), y: c.y + 18 + offset * step };
      }
      const p = dock(start, far ? -dir : dir);
      const q = unresolved ? { x: p.x + 32, y: p.y } : dock(end, far ? dir : delta ? -dir : dir);
      if (far) {
        // Stagger long runs away from each other, including their two docks.
        if (Math.abs(p.x - start.x - width/2) > width/2 - pad ||
            Math.abs(q.x - end.x - width/2) > width/2 - pad) continue;
      } else if (p.y >= start.y + start.height - 4 || q.y >= end.y + end.height - 4) continue;
      const y = bottom + step * retry;
      const x = p.x + dir * (48 + retry * step);
      const points = far ? [p, { x: p.x, y }, { x: q.x, y }, q]
        : p.y === q.y ? [p, q] : [p, { x, y: p.y }, { x, y: q.y }, q];
      const candidate = { id, source: start.key, target: end.key, points };
      if (checkRouteSpacing({ rects, routes: [...accepted, candidate], barriers: plan.headers }).conflictCount) continue;
      accepted.push(candidate);
      for (const [key, value] of used) ports.set(key, value);
      if (far) bottom = y + spacing.gapMinBlock;
      return [{ id, points, paint, gaps, unresolved, flow: link.flow, remove: link.remove, far, ...(link.coverage?.length ? {coverage:link.coverage} : {}) }];
    }
    omitted.push(ordinal);
    return [];
  });
  // Adjacent cards can leave just 24 units for the route. Reserve numbered
  // rows below all tracks so the labels survive standalone SVG and print.
  const annotated = routes.map(r => {
    if (!r.coverage) return r;
    const labelTop = bottom;
    bottom += r.coverage.length * metric.rowHeight;
    return { ...r, coverage:r.coverage, labelTop };
  });
  return { routes:annotated, omitted, bottom };
}

const red = "var(--st-semantic-feedback-error,#dc2626)";
function drawRoute(r: ReturnType<typeof route>["routes"][number]) {
  const { points, paint, unresolved, far } = r;
  const ink = unresolved ? red : paint.ink;
  const dash = paint.dash ? ` stroke-dasharray="${paint.dash}"` : "";
  const path = (d: string, color = ink, pattern = dash) =>
    `<path d="${d}" fill="none" stroke="${color}" stroke-width="3.5"${pattern}/>`;
  const p = points[0]!, q = points.at(-1)!, before = points.at(-2)!;
  const dir = Math.sign(q.x - p.x) || 1;
  const y = far ? before.y : p.y;
  let out = "";
  // A companion identifies a link, never a set of skipped ranks. Cut its
  // clear horizontal run once. Same-level declarations stay on the owner.
  const cut = !unresolved && !r.gaps.length && r.coverage?.some(c => c.status === "not-covered" && c.spansLevels);
  if (cut) {
    const a = far ? points[1]! : p;
    const b = points[far ? 2 : 1]!;
    const centre = (a.x + b.x) / 2;
    const side = Math.sign(b.x - a.x);
    const l = centre - side * 6, h = centre + side * 6;
    const left = centre - side * 16, right = centre + side * 16;
    out += path(`M${p.x} ${p.y}V${y}H${left}`);
    out += path(`M${left} ${y}H${l}M${h} ${y}H${right}`, red);
    out += path(`M${l} ${y-5}v10M${h} ${y-5}v10`, red, "");
    out += path(`M${right} ${y}L` + points.slice(far ? 2 : 1).map(v => `${v.x} ${v.y}`).join("L"));
  } else if (far) {
    let run = `M${p.x} ${p.y}V${y}`;
    for (const { x1, x2 } of r.gaps) {
      const centre = (x1 + x2) / 2;
      const l = centre - 24 * dir, h = centre + 24 * dir;
      out += path(run + "H" + x1);
      out += path(`M${x1} ${y}H${l}M${h} ${y}H${x2}`, red);
      out += path(`M${l} ${y-9}v18M${h} ${y-9}v18`, red, "");
      out += `<text x="${centre}" y="${y+6}" text-anchor="middle" fill="${red}">Gap</text>`;
      run = `M${x2} ${y}`;
    }
    out += path(run + `H${q.x}V${q.y}`);
  } else out += path("M" + points.map(v => `${v.x} ${v.y}`).join("L"));
  if (unresolved) {
    out += path(`M${q.x-8} ${y-7}v14M${q.x} ${y-7}v14`, red, "");
    out += `<text x="${p.x+4}" y="${y+22}" font-size="14" fill="${red}">Unresolved</text>`;
  } else if (r.flow) {
    const angle = far ? -90 : q.x < before.x ? 180 : 0;
    out += `<path transform="translate(${q.x} ${q.y}) rotate(${angle})" d="M0 0L-12 -6V6Z" fill="${ink}"/>`;
  }
  const spanLabel = (item: LineageCoverage) => item.status !== "not-covered" ? ""
    : item.spansLevels ? " · Across levels" : " · Within level";
  const labels = "labelTop" in r ? r.coverage.map((item,i) => {
    const { ink:color, glyph, label } = coverageStyles[item.status];
    const baseline = r.labelTop + (i+1)*metric.rowHeight - 5;
    const count = item.count > 1 ? ` (${item.count})` : "";
    const sample = item.status === "partial"
      ? path(`M${pad} ${baseline-5}h32`,color,` stroke-dasharray="${connectorDashArray("dotted")}"`) : "";
    return sample + `<text x="${pad+44}" y="${baseline}" font-size="14">Link ${r.id} · <tspan fill="${color}">${glyph} ${label}</tspan>${count}${spanLabel(item)}</text>`;
  }).join("") : "";
  const mark = r.remove ? `<tspan fill="${red}"> ×</tspan>` : "";
  const labelX = far ? p.x + dir*48 : p.x + dir*24;
  const title = r.coverage?.length ? "<title>"+r.coverage.map(c => coverageStyles[c.status].label + spanLabel(c)).join(" / ")+"</title>" : "";
  return `<g data-link="${r.id}">${title}${out}<text x="${labelX}" y="${y-6}" text-anchor="middle" font-size="14">${r.id}${mark}</text>${labels}</g>`;
}

/** Supply the record scope only when embedding the drawing beside its HTML records. */
export function prepareLineage(columns: LineageColumn[], links: DirectLink[], recordScope?: string) {
  const plan = place(columns);
  const { routes, omitted, bottom } = route(plan, links);
  const w = Math.max(1, columns.length) * stride + pad;
  const height = bottom + pad;
  const geometry = canonicalise({ version: "m1", ...plan, routes, omitted, width: w, height });
  const headers = plan.headers.map(h =>
    `<g class="lane-${h.rank}"><rect x="${h.x}" y="${h.y}" width="${width}" height="${h.height}" fill="var(--st-component-lineage-bandBackground,#f8fafc)"/>` +
    `<text x="${h.x+12}" y="${h.y+24}" font-weight="${h.level ? 700 : 500}">${escapeXml(h.label)}</text></g>`);
  // Paint once. Only the focusable wrapper differs between a direct archive
  // and an opaque frame, where even a fragment can navigate to the host.
  const cards = plan.cards.map(c => {
    const card = renderEntityCardSvg(c.model, { variant: "lineage", static: true });
    const key = escapeXml(c.key);
    const attrs = `data-key="${key}" aria-label="${escapeXml(c.model.title)}" tabindex="0"`;
    const wrap = (content: string) => `<g transform="translate(${c.x} ${c.y})">${content}</g>`;
    if (!recordScope) return { archive: wrap(card), frame: wrap(card) };
    return {
      archive: wrap(`<a href="#${escapeXml(recordScope)}-${key}" ${attrs}>${card}</a>`),
      frame: wrap(`<g role="button" ${attrs}>${card}</g>`),
    };
  });
  const start = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${height}" viewBox="0 0 ${w} ${height}" preserveAspectRatio="xMinYMin meet" role="${recordScope ? "group" : "img"}" aria-label="Lineage overview. Full links and fields follow." font-family="system-ui,sans-serif" font-size="18" fill="var(--st-semantic-text-primary,#172033)">` +
    headers.join("") + routes.map(drawRoute).join("");
  const svg = start + cards.map(c => c.archive).join("") + "</svg>";
  const frameSvg = recordScope ? start + cards.map(c => c.frame).join("") + "</svg>" : svg;
  return Object.freeze({ geometry, svg, frameSvg, width: w, height, omitted });
}
