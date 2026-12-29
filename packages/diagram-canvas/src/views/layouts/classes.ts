// Class view. Contracts above, implementations below; the links that implement one contract share a trunk.
import type { Layout, Rect, Vec } from "../model.js";
import { grid } from "./grid.js";

const base = grid({ cell: (card, rank) => ({ col: card.order ?? 0, row: card.rank ?? rank.get(card.id) ?? 0 }) });
/** A link that joins the trunk ends just after its own rounded corner. */
const CORNER = 16;
const inheritance = new Set(["implements", "realization", "inherits", "generalization", "specialization"]);
const classRelations = new Set([...inheritance, "composition", "aggregation", "dependency"]);
export const classes: Layout = {
  prepare(graph) {
    return base.prepare!({ ...graph, links: graph.links.map(link =>
      link.classEnds || classRelations.has(link.type) ? { ...link, classRelation: true } : link) });
  },
  place(input) {
    const plan = base.place(input);
    const routes = new Map<string, Vec[]>(), joins = new Set<string>();
    const families = new Map<string, typeof input.graph.links[number][]>();
    for (const link of input.graph.links) {
      if (inheritance.has(link.type)) {
        families.set(link.to, [...(families.get(link.to) ?? []), link]);
      }
    }
    for (const [target, links] of families) {
      // Distinct relation kinds must keep distinct shafts and heads.
      if (links.some(link => link.type !== links[0]!.type)) continue;
      const top: Rect = plan.boxes.get(target)!, trunk = top.x + top.width / 2, below = top.y + top.height;
      const bus = Math.min(...links.map((link) => plan.boxes.get(link.from)!.y)) - 38;
      links.forEach((link, index) => {
        const box = plan.boxes.get(link.from)!, x = box.x + box.width / 2;
        if (index > 0) joins.add(link.id);
        const up: Vec[] = [{ x, y: box.y }, { x, y: bus }];
        routes.set(link.id, index === 0 ? (Math.abs(x - trunk) < 1 ? [{ x, y: box.y }, { x: trunk, y: below }] : [...up, { x: trunk, y: bus }, { x: trunk, y: below }]) : [...up, { x: trunk, y: bus }, { x: trunk, y: bus - CORNER }]);
      });
    }
    return { ...plan, routes, joins };
  },
};
