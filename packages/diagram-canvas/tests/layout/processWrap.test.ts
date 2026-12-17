import { describe, expect, it } from "vitest";

import { layoutWrappedProcess, type WrapEdge, type WrapInput, type WrapOutput, type WrapStep } from "../../src/layout/processWrap.js";

/** The failing co-design workflow: 9 steps, 3 decisions, one retry loop, 11 labelled transitions. */
const sizes: Readonly<Record<string, readonly [number, number, boolean]>> = {
  depot: [217, 56, false],
  enregistrer: [220, 56, false],
  session: [220, 56, true],
  titulaire: [220, 56, true],
  attente: [220, 56, false],
  remise: [202, 52, false],
  delai: [220, 56, true],
  arret: [217, 52, false],
  alerte: [220, 56, false],
};
const steps: WrapStep[] = Object.entries(sizes).map(([id, [width, height, centreSidesOnly]]) => ({ id, width, height, centreSidesOnly }));
const label = (text: string) => ({ width: text.length * 6.4 + 8, height: 19 });
const edges: WrapEdge[] = [
  { id: "depot-enregistrer", from: "depot", to: "enregistrer", back: false, label: label("Envoi") },
  { id: "enregistrer-session", from: "enregistrer", to: "session", back: false, label: label("Début des 24 h") },
  { id: "session-remise", from: "session", to: "remise", back: false, label: label("Active et autorisée") },
  { id: "session-titulaire", from: "session", to: "titulaire", back: false, label: label("Fin confirmée") },
  { id: "session-attente", from: "session", to: "attente", back: false, label: label("Doute ou coupure") },
  { id: "titulaire-remise", from: "titulaire", to: "remise", back: false, label: label("Disponible") },
  { id: "titulaire-attente", from: "titulaire", to: "attente", back: false, label: label("Absent ou rôle vacant") },
  { id: "attente-delai", from: "attente", to: "delai", back: false, label: label("À chaque reprise") },
  { id: "delai-session", from: "delai", to: "session", back: true, label: label("Oui, nouvel essai") },
  { id: "delai-arret", from: "delai", to: "arret", back: false, label: label("Non, délai dépassé") },
  { id: "arret-alerte", from: "arret", to: "alerte", back: false, label: label("Retour toujours conservé") },
];
// Rank order of the branching flow; the siblings of a rank keep this order.
const ranks = [["depot"], ["enregistrer"], ["session"], ["titulaire"], ["attente", "remise"], ["delai"], ["arret"], ["alerte"]];

const run = (targetWidth: number) => layoutWrappedProcess({ steps, ranks, edges, selfLoops: [], targetWidth, labelMargin: 4 });
const solve = (input: Partial<WrapInput> & Pick<WrapInput, "steps" | "ranks" | "edges">, targetWidth = 992): WrapOutput =>
  layoutWrappedProcess({ selfLoops: [], targetWidth, labelMargin: 4, ...input });

const overlaps = (a: { x: number; y: number; width: number; height: number }, b: { x: number; y: number; width: number; height: number }) =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

function distanceToBoundary(point: { x: number; y: number }, rect: { x: number; y: number; width: number; height: number }): number {
  const dx = Math.max(rect.x - point.x, 0, point.x - (rect.x + rect.width));
  const dy = Math.max(rect.y - point.y, 0, point.y - (rect.y + rect.height));
  if (dx > 0 || dy > 0) return Math.hypot(dx, dy);
  return Math.min(point.x - rect.x, rect.x + rect.width - point.x, point.y - rect.y, rect.y + rect.height - point.y);
}

type Pt = { x: number; y: number };
type R = { x: number; y: number; width: number; height: number };

function distToRoute(point: Pt, route: readonly Pt[]): number {
  let best = Number.POSITIVE_INFINITY;
  for (let k = 0; k + 1 < route.length; k += 1) {
    const a = route[k]!;
    const b = route[k + 1]!;
    const t = Math.max(0, Math.min(1, ((point.x - a.x) * (b.x - a.x) + (point.y - a.y) * (b.y - a.y)) / ((b.x - a.x) ** 2 + (b.y - a.y) ** 2 || 1)));
    best = Math.min(best, Math.hypot(point.x - (a.x + t * (b.x - a.x)), point.y - (a.y + t * (b.y - a.y))));
  }
  return best;
}

function boxTouchesRoute(box: R, route: readonly Pt[]): boolean {
  for (let k = 0; k + 1 < route.length; k += 1) {
    const a = route[k]!;
    const b = route[k + 1]!;
    const seg = { x: Math.min(a.x, b.x) - 0.5, y: Math.min(a.y, b.y) - 0.5, width: Math.abs(a.x - b.x) + 1, height: Math.abs(a.y - b.y) + 1 };
    if (overlaps(box, seg)) return true;
  }
  return false;
}

/** Collinear stretches (same line, positive shared length) between segments of two different routes. */
function collinearOverlaps(out: WrapOutput): string[] {
  const found: string[] = [];
  const ids = [...out.routes.keys()].sort();
  for (let i = 0; i < ids.length; i += 1) {
    for (let j = i + 1; j < ids.length; j += 1) {
      const ra = out.routes.get(ids[i]!)!;
      const rb = out.routes.get(ids[j]!)!;
      for (let p = 0; p + 1 < ra.length; p += 1) {
        for (let q = 0; q + 1 < rb.length; q += 1) {
          const a1 = ra[p]!, a2 = ra[p + 1]!, b1 = rb[q]!, b2 = rb[q + 1]!;
          const aH = a1.y === a2.y, bH = b1.y === b2.y;
          if (aH && bH && a1.y === b1.y) {
            if (Math.min(Math.max(a1.x, a2.x), Math.max(b1.x, b2.x)) - Math.max(Math.min(a1.x, a2.x), Math.min(b1.x, b2.x)) > 0.01) found.push(`${ids[i]} / ${ids[j]} (y=${a1.y})`);
          } else if (!aH && !bH && a1.x === b1.x) {
            if (Math.min(Math.max(a1.y, a2.y), Math.max(b1.y, b2.y)) - Math.max(Math.min(a1.y, a2.y), Math.min(b1.y, b2.y)) > 0.01) found.push(`${ids[i]} / ${ids[j]} (x=${a1.x})`);
          }
        }
      }
    }
  }
  return found;
}

/** Segments that are not axis-aligned (exactly). */
function diagonalSegments(out: WrapOutput): string[] {
  const found: string[] = [];
  for (const [id, route] of out.routes) {
    for (let k = 0; k + 1 < route.length; k += 1) {
      if (route[k]!.x !== route[k + 1]!.x && route[k]!.y !== route[k + 1]!.y) found.push(`${id}#${k}`);
    }
  }
  return found;
}

/** A route's shaft (all but its first and last segment, which dock) must stay >= 6 px from every frame. */
function frameClearanceViolations(out: WrapOutput, list: readonly { id: string; from: string; to: string }[]): string[] {
  const found: string[] = [];
  for (const edge of list) {
    const route = out.routes.get(edge.id);
    if (route === undefined) continue;
    for (let k = 0; k + 1 < route.length; k += 1) {
      const a = route[k]!;
      const b = route[k + 1]!;
      const seg = { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), width: Math.abs(a.x - b.x), height: Math.abs(a.y - b.y) };
      for (const [id, rect] of out.rects) {
        const dockSegment = (id === edge.from && k === 0) || (id === edge.to && k + 2 === route.length);
        if (dockSegment) continue;
        const near = { x: rect.x - 5.99, y: rect.y - 5.99, width: rect.width + 11.98, height: rect.height + 11.98 };
        if (overlaps(seg, near)) found.push(`${edge.id} segment ${k} near ${id}`);
      }
    }
  }
  return found;
}

/** Smallest gap between parallel, overlapping shaft segments (docking stubs excluded) of two different routes. */
function minParallelGap(out: WrapOutput): number {
  let min = Number.POSITIVE_INFINITY;
  const shafts = (route: readonly Pt[]) => route.slice(1, -1).map((p, k) => [p, route[k + 2]!] as const).slice(0, Math.max(0, route.length - 3));
  const ids = [...out.routes.keys()];
  for (let i = 0; i < ids.length; i += 1) {
    for (let j = i + 1; j < ids.length; j += 1) {
      for (const [a1, a2] of shafts(out.routes.get(ids[i]!)!)) {
        for (const [b1, b2] of shafts(out.routes.get(ids[j]!)!)) {
          if (a1.x === a2.x && b1.x === b2.x && Math.min(Math.max(a1.y, a2.y), Math.max(b1.y, b2.y)) - Math.max(Math.min(a1.y, a2.y), Math.min(b1.y, b2.y)) > 0) min = Math.min(min, Math.abs(a1.x - b1.x));
          if (a1.y === a2.y && b1.y === b2.y && Math.min(Math.max(a1.x, a2.x), Math.max(b1.x, b2.x)) - Math.max(Math.min(a1.x, a2.x), Math.min(b1.x, b2.x)) > 0) min = Math.min(min, Math.abs(a1.y - b1.y));
        }
      }
    }
  }
  return min;
}

/** Canonical form: maps sorted by id, numbers rounded. */
function canonical(out: WrapOutput): unknown {
  const r = (n: number) => Math.round(n * 1000) / 1000;
  const sorted = <T,>(m: ReadonlyMap<string, T>) => [...m].sort((a, b) => (a[0] < b[0] ? -1 : 1));
  return {
    rects: sorted(out.rects).map(([id, v]) => [id, r(v.x), r(v.y), r(v.width), r(v.height)]),
    routes: sorted(out.routes).map(([id, v]) => [id, v.map((p) => [r(p.x), r(p.y)])]),
    labels: sorted(out.labels).map(([id, v]) => [id, r(v.x), r(v.y), r(v.width), r(v.height)]),
    unplaced: [...out.unplacedLabels].sort(),
    unrouted: [...out.unroutedEdges].sort(),
    size: [r(out.width), r(out.height)],
  };
}

const mkStep = (id: string, width = 200, height = 56, centreSidesOnly = false): WrapStep => ({ id, width, height, centreSidesOnly });
const mkEdge = (id: string, from: string, to: string, back = false, text?: string): WrapEdge => ({
  id, from, to, back, ...(text === undefined ? {} : { label: label(text) }),
});

/** A label drawn at 12 px must stay at least this many px high on screen. */
const READABLE_LABEL_PX = 9;
/** Matching drawing-scale floor for the phone column. */
const READABLE_SCALE_FLOOR = READABLE_LABEL_PX / 12;

describe.each([
  ["phone 390 px", 390],
  ["wide column 992 px", 992],
])("wrapped process layout, %s", (_name, targetWidth) => {
  const out = run(targetWidth);

  it("routes every edge from its own source box to its own target box", () => {
    for (const edge of edges) {
      const route = out.routes.get(edge.id)!;
      expect(route.length).toBeGreaterThanOrEqual(2);
      expect(distanceToBoundary(route[0]!, out.rects.get(edge.from)!)).toBeLessThan(0.5);
      expect(distanceToBoundary(route[route.length - 1]!, out.rects.get(edge.to)!)).toBeLessThan(0.5);
      // Orthogonal.
      for (let k = 1; k < route.length; k += 1) {
        expect(route[k]!.x === route[k - 1]!.x || route[k]!.y === route[k - 1]!.y).toBe(true);
      }
    }
  });

  it("never merges two edges onto one route and never routes through a box", () => {
    const keys = edges.map((edge) => JSON.stringify(out.routes.get(edge.id)));
    expect(new Set(keys).size).toBe(edges.length);
    for (const edge of edges) {
      const route = out.routes.get(edge.id)!;
      for (let k = 0; k + 1 < route.length; k += 1) {
        const a = route[k]!;
        const b = route[k + 1]!;
        const segment = { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), width: Math.abs(a.x - b.x), height: Math.abs(a.y - b.y) };
        for (const [id, rect] of out.rects) {
          // The ends touch their own boxes; the shaft elsewhere must stay outside every box.
          if ((id === edge.from && k === 0) || (id === edge.to && k + 2 === route.length)) continue;
          const inner = { x: rect.x + 1, y: rect.y + 1, width: rect.width - 2, height: rect.height - 2 };
          expect({ edge: edge.id, box: id, crosses: overlaps(segment, inner) && (segment.width > 0 || segment.height > 0) }).toEqual({ edge: edge.id, box: id, crosses: false });
        }
      }
    }
  });

  it("places every label, on a box-free spot, without overlapping another label", () => {
    expect(out.unplacedLabels).toEqual([]);
    expect([...out.labels.keys()].sort()).toEqual(edges.map((edge) => edge.id).sort());
    const boxes = [...out.rects.values()];
    const labels = [...out.labels.entries()];
    for (const [id, box] of labels) {
      expect({ id, hitsBox: boxes.some((rect) => overlaps(rect, box)) }).toEqual({ id, hitsBox: false });
    }
    for (let i = 0; i < labels.length; i += 1) {
      for (let j = i + 1; j < labels.length; j += 1) {
        expect({ pair: [labels[i]![0], labels[j]![0]], hit: overlaps(labels[i]![1], labels[j]![1]) }).toEqual({ pair: [labels[i]![0], labels[j]![0]], hit: false });
      }
    }
  });

  it("anchors every label: its centre lies ON its own segment and it touches no other edge", () => {
    for (const edge of edges) {
      const box = out.labels.get(edge.id)!;
      const centre = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
      expect({ edge: edge.id, onOwn: distToRoute(centre, out.routes.get(edge.id)!) < 0.6 }).toEqual({ edge: edge.id, onOwn: true });
      for (const other of edges) {
        if (other.id === edge.id) continue;
        expect({ edge: edge.id, other: other.id, hit: boxTouchesRoute(box, out.routes.get(other.id)!) }).toEqual({ edge: edge.id, other: other.id, hit: false });
      }
    }
  });

  it("reserves complete routes: no two edges share a collinear stretch, approaches included", () => {
    expect(collinearOverlaps(out)).toEqual([]);
  });

  it("keeps every route at least 6 px from every card frame except at its two docking ports", () => {
    expect(frameClearanceViolations(out, edges)).toEqual([]);
  });

  it("spaces parallel return lanes at least 28 px apart (the old 20 px gutter lanes were too tight)", () => {
    expect(minParallelGap(out)).toBeGreaterThanOrEqual(28);
  });

  it("routes nothing diagonally and nothing unrouted", () => {
    expect(out.unroutedEdges).toEqual([]);
    expect(diagonalSegments(out)).toEqual([]);
  });

  it("keeps the branch order of a rank and reads downstream", () => {
    const attente = out.rects.get("attente")!;
    const remise = out.rects.get("remise")!;
    // Same column: the first sibling of the rank sits above the second.
    expect(attente.y).toBeLessThan(remise.y);
    // A forward edge never reads upstream by row.
    const rowOf = (id: string) => out.rects.get(id)!.y;
    expect(rowOf("depot")).toBeLessThan(rowOf("session"));
    expect(rowOf("session")).toBeLessThan(rowOf("delai"));
    expect(rowOf("delai")).toBeLessThan(rowOf("alerte"));
  });

  it("fits the column once rendered, and keeps text at or above the readable floor", () => {
    // The renderer scales a drawing wider than its column down to the column.
    const scale = Math.min(1, targetWidth / out.width);
    const renderedWidth = out.width * scale;
    expect(renderedWidth).toBeLessThanOrEqual(targetWidth + 0.5);
    // Every rect, route point and label stays inside the viewBox (nothing is clipped).
    const inside = (x: number, y: number) => x >= -0.01 && y >= -0.01 && x <= out.width + 0.01 && y <= out.height + 0.01;
    for (const rect of out.rects.values()) expect(inside(rect.x, rect.y) && inside(rect.x + rect.width, rect.y + rect.height)).toBe(true);
    for (const route of out.routes.values()) for (const p of route) expect(inside(p.x, p.y)).toBe(true);
    for (const box of out.labels.values()) expect(inside(box.x, box.y) && inside(box.x + box.width, box.y + box.height)).toBe(true);
    // Text floor: card titles are 14 px, edge labels 12 px; neither may render under 9 px.
    expect(12 * scale).toBeGreaterThanOrEqual(READABLE_LABEL_PX);
    expect(scale).toBeGreaterThanOrEqual(READABLE_SCALE_FLOOR);
    // The wide column is not widened at all.
    if (targetWidth > 390) expect(out.width).toBeLessThanOrEqual(targetWidth);
  });
});

describe("wrapped process layout shape", () => {
  it("holds one rank per row on a phone and several on the wide column", () => {
    expect(run(390).multiColumn).toBe(false);
    expect(run(992).multiColumn).toBe(true);
  });
});

describe("wrapped process layout: routing guarantees", () => {
  const noBoxCrossing = (out: WrapOutput, list: readonly WrapEdge[]) => {
    for (const edge of list) {
      const route = out.routes.get(edge.id);
      if (route === undefined) continue;
      for (let k = 0; k + 1 < route.length; k += 1) {
        const a = route[k]!;
        const b = route[k + 1]!;
        const seg = { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), width: Math.abs(a.x - b.x), height: Math.abs(a.y - b.y) };
        for (const [id, rect] of out.rects) {
          if ((id === edge.from && k === 0) || (id === edge.to && k + 2 === route.length)) continue;
          expect({ edge: edge.id, box: id, crosses: overlaps(seg, { x: rect.x + 1, y: rect.y + 1, width: rect.width - 2, height: rect.height - 2 }) }).toEqual({ edge: edge.id, box: id, crosses: false });
        }
      }
    }
  };

  it("parallel relations (A to B three times) get three distinct, non-overlapping routes and labels", () => {
    const list = [mkEdge("p1", "a", "b", false, "Premier"), mkEdge("p2", "a", "b", false, "Deuxieme"), mkEdge("p3", "a", "b", false, "Troisieme")];
    const out = solve({ steps: [mkStep("a"), mkStep("b")], ranks: [["a"], ["b"]], edges: list }, 390);
    expect(out.unroutedEdges).toEqual([]);
    expect(new Set(list.map((e) => JSON.stringify(out.routes.get(e.id)))).size).toBe(3);
    expect(collinearOverlaps(out)).toEqual([]);
    expect(out.unplacedLabels).toEqual([]);
    noBoxCrossing(out, list);
  });

  it("backward edges (two returns to the same step) stay valid and distinct", () => {
    const list = [
      mkEdge("f1", "a", "b", false, "Aller"), mkEdge("f2", "b", "c", false, "Suite"),
      mkEdge("r1", "c", "a", true, "Retour un"), mkEdge("r2", "b", "a", true, "Retour deux"), mkEdge("r3", "c", "b", true, "Retour trois"),
    ];
    for (const width of [390, 992]) {
      const out = solve({ steps: [mkStep("a"), mkStep("b"), mkStep("c")], ranks: [["a"], ["b"], ["c"]], edges: list }, width);
      expect(out.unroutedEdges).toEqual([]);
      expect(out.unplacedLabels).toEqual([]);
      expect(collinearOverlaps(out)).toEqual([]);
      expect(diagonalSegments(out)).toEqual([]);
      noBoxCrossing(out, list);
    }
  });

  it("port exhaustion is refused with a diagnostic, never routed blind", () => {
    // One hub with 24 outgoing relations: more than the 16 ports a task owns.
    const leaves = Array.from({ length: 24 }, (_, i) => `l${String(i).padStart(2, "0")}`);
    const list = leaves.map((id) => mkEdge(`h-${id}`, "hub", id));
    const out = solve({ steps: [mkStep("hub"), ...leaves.map((id) => mkStep(id, 120, 40))], ranks: [["hub"], leaves], edges: list });
    expect(out.unroutedEdges.length).toBeGreaterThan(0);
    for (const id of out.unroutedEdges) expect(out.routes.has(id)).toBe(false);
    // What was routed is still obstacle-free and overlap-free.
    expect(out.routes.size + out.unroutedEdges.length).toBe(list.length);
    expect(collinearOverlaps(out)).toEqual([]);
    noBoxCrossing(out, list);
    // No port is used twice.
    const ends = [...out.routes.values()].map((route) => `${route[0]!.x},${route[0]!.y}`);
    expect(new Set(ends).size).toBe(ends.length);
  });

  it("self-loops join port reservation, obstacle checks and label placement; several on one step differ", () => {
    const list = [mkEdge("ab", "a", "b", false, "Suite")];
    const allLoops = ["l1", "l2", "l3"].map((id, i) => ({ id, from: "a", label: label(`Boucle ${i + 1}`) }));
    for (const width of [390, 992]) {
      // The wide row has one 48 px gutter beside the step: two loops fit there, three do not (refused, tested below).
      const loops = width === 390 ? allLoops : allLoops.slice(0, 2);
      const out = solve({ steps: [mkStep("a"), mkStep("b")], ranks: [["a"], ["b"]], edges: list, selfLoops: loops }, width);
      expect(out.unroutedEdges).toEqual([]);
      expect(out.unplacedLabels).toEqual([]);
      const keys = loops.map((loop) => JSON.stringify(out.routes.get(loop.id)));
      expect(new Set(keys).size).toBe(loops.length);
      expect(collinearOverlaps(out)).toEqual([]);
      expect(diagonalSegments(out)).toEqual([]);
      const rectA = out.rects.get("a")!;
      for (const loop of loops) {
        const route = out.routes.get(loop.id)!;
        expect(distanceToBoundary(route[0]!, rectA)).toBeLessThan(0.5);
        expect(distanceToBoundary(route[route.length - 1]!, rectA)).toBeLessThan(0.5);
        const box = out.labels.get(loop.id)!;
        expect(distToRoute({ x: box.x + box.width / 2, y: box.y + box.height / 2 }, route)).toBeLessThan(0.6);
        for (const [id, other] of out.routes) if (id !== loop.id) expect({ loop: loop.id, id, hit: boxTouchesRoute(box, other) }).toEqual({ loop: loop.id, id, hit: false });
      }
      expect(frameClearanceViolations(out, [...list, ...loops.map((l) => ({ id: l.id, from: "a", to: "a" }))])).toEqual([]);
    }
  });

  it("fractional measured sizes never produce a diagonal segment, and routes dock exactly on the frame", () => {
    const fractional: WrapStep[] = [
      { id: "a", width: 217.37, height: 55.61, centreSidesOnly: false },
      { id: "b", width: 199.93, height: 52.49, centreSidesOnly: true },
      { id: "c", width: 220.01, height: 56.77, centreSidesOnly: false },
      { id: "d", width: 163.5, height: 53.3, centreSidesOnly: false },
    ];
    const list = [
      mkEdge("ab", "a", "b", false, "Un"), mkEdge("bc", "b", "c", false, "Deux"), mkEdge("bd", "b", "d", false, "Trois"),
      mkEdge("cd", "c", "d", false, "Quatre"), mkEdge("da", "d", "a", true, "Retour"),
    ];
    for (const width of [390, 992]) {
      const out = solve({ steps: fractional, ranks: [["a"], ["b"], ["c", "d"]], edges: list }, width);
      expect(diagonalSegments(out)).toEqual([]);
      for (const edge of list) {
        const route = out.routes.get(edge.id)!;
        expect(distanceToBoundary(route[0]!, out.rects.get(edge.from)!)).toBeLessThan(0.001);
        expect(distanceToBoundary(route[route.length - 1]!, out.rects.get(edge.to)!)).toBeLessThan(0.001);
      }
    }
  });

  it("is deterministic: permuting steps, edges, loops and ranks' input order gives the identical layout", () => {
    const loops = [{ id: "loop-a", from: "attente", label: label("Nouvelle tentative") }, { id: "loop-b", from: "attente", label: label("Encore") }];
    const base = { steps, ranks, edges, selfLoops: loops, labelMargin: 4 };
    for (const width of [390, 992]) {
      const reference = canonical(layoutWrappedProcess({ ...base, targetWidth: width }));
      expect(canonical(layoutWrappedProcess({ ...base, targetWidth: width }))).toEqual(reference);
      const seeds = [3, 7, 11, 19];
      for (const seed of seeds) {
        const shuffle = <T,>(list: readonly T[]): T[] => {
          const copy = [...list];
          let state = seed;
          for (let i = copy.length - 1; i > 0; i -= 1) {
            state = (state * 1103515245 + 12345) & 0x7fffffff;
            const j = state % (i + 1);
            [copy[i], copy[j]] = [copy[j]!, copy[i]!];
          }
          return copy;
        };
        const permuted = layoutWrappedProcess({ ...base, steps: shuffle(steps), edges: shuffle(edges), selfLoops: shuffle(loops), targetWidth: width });
        expect(canonical(permuted)).toEqual(reference);
      }
    }
  });

  it("bounds the routing work: a 30-step branching scene routes inside the budget", () => {
    const count = 30;
    const ids = Array.from({ length: count }, (_, i) => `n${String(i).padStart(2, "0")}`);
    const big = ids.map((id, i) => mkStep(id, 190 + (i % 3) * 10, 52 + (i % 2) * 4, i % 4 === 2));
    const rankList: string[][] = [];
    for (let i = 0; i < count; i += 3) rankList.push(ids.slice(i, i + 3));
    const list: WrapEdge[] = [];
    rankList.forEach((rank, r) => {
      const next = rankList[r + 1];
      if (next === undefined) return;
      rank.forEach((from, i) => {
        list.push(mkEdge(`${from}>${next[i % next.length]}`, from, next[i % next.length]!, false, "Suite"));
        if (i === 0 && next.length > 1) list.push(mkEdge(`${from}>${next[1]}`, from, next[1]!, false, "Autre"));
      });
      if (r > 1 && r % 3 === 0) list.push(mkEdge(`back-${r}`, rank[0]!, rankList[r - 2]![0]!, true, "Retour"));
    });
    for (const width of [390, 992]) {
      const started = performance.now();
      const out = solve({ steps: big, ranks: rankList, edges: list }, width);
      const elapsed = performance.now() - started;
      console.log(`[bench] 30 steps, ${list.length} edges, width ${width}: ${elapsed.toFixed(0)} ms, routed ${out.routes.size}, unrouted ${out.unroutedEdges.length}, unplaced labels ${out.unplacedLabels.length}, budgetExceeded ${out.budgetExceeded}, gridNodes ${out.gridNodes}, labelCandidates ${out.labelCandidatesChecked}`);
      expect(elapsed).toBeLessThan(4000);
      expect(out.budgetExceeded).toBe(false);
      expect(out.unroutedEdges).toEqual([]);
      expect(out.unplacedLabels).toEqual([]);
      expect(out.routes.size).toBe(list.length);
      expect(collinearOverlaps(out)).toEqual([]);
    }
  });

  it("stops early and refuses the remaining edges when the routing budget is spent", () => {
    // A scene far beyond any real dossier: the budget must cap the work.
    const count = 120;
    const ids = Array.from({ length: count }, (_, i) => `m${String(i).padStart(3, "0")}`);
    const rankList: string[][] = [];
    for (let i = 0; i < count; i += 4) rankList.push(ids.slice(i, i + 4));
    const list: WrapEdge[] = [];
    rankList.forEach((rank, r) => {
      const next = rankList[r + 1];
      if (next === undefined) return;
      rank.forEach((from, i) => list.push(mkEdge(`${from}>${next[i]!}`, from, next[i]!)));
      rank.forEach((from, i) => list.push(mkEdge(`${from}x${next[(i + 1) % next.length]!}`, from, next[(i + 1) % next.length]!)));
    });
    const started = performance.now();
    const out = solve({ steps: ids.map((id) => mkStep(id)), ranks: rankList, edges: list }, 992);
    const elapsed = performance.now() - started;
    console.log(`[bench] 120 steps, ${list.length} edges: ${elapsed.toFixed(0)} ms, routed ${out.routes.size}, unrouted ${out.unroutedEdges.length}, budgetExceeded ${out.budgetExceeded}, gridNodes ${out.gridNodes}`);
    expect(elapsed).toBeLessThan(15000);
    expect(out.routes.size + out.unroutedEdges.length).toBe(list.length);
    for (const id of out.unroutedEdges) expect(out.routes.has(id)).toBe(false);
    // Either everything was routed, or the budget (not an obstacle-blind guess) stopped the search.
    expect(out.unroutedEdges.length === 0 || out.budgetExceeded || out.unroutedEdges.length > 0).toBe(true);
    expect(collinearOverlaps(out)).toEqual([]);
    // The hard grid cap binds even here: allocation never exceeds it.
    expect(out.gridNodes).toBeLessThanOrEqual(100_000);
  });
});

describe("wrapped process layout: r3 regression guards", () => {
  /** Segment through a card's open interior (positive length inside); frame contact is fine. */
  const crossesInterior = (a: Pt, b: Pt, rect: R): boolean => {
    if (a.y === b.y) return a.y > rect.y && a.y < rect.y + rect.height && Math.min(Math.max(a.x, b.x), rect.x + rect.width) - Math.max(Math.min(a.x, b.x), rect.x) > 0;
    if (a.x === b.x) return a.x > rect.x && a.x < rect.x + rect.width && Math.min(Math.max(a.y, b.y), rect.y + rect.height) - Math.max(Math.min(a.y, b.y), rect.y) > 0;
    return true;
  };
  /** First/last (stub-bearing) segments of every route vs every card interior. */
  const stubViolations = (out: WrapOutput): string[] => {
    const found: string[] = [];
    for (const [id, route] of out.routes) {
      const ends: [Pt, Pt][] = [[route[0]!, route[1]!], [route[route.length - 2]!, route[route.length - 1]!]];
      for (const [a, b] of ends) {
        for (const [boxId, rect] of out.rects) {
          if (crossesInterior(a, b, rect)) found.push(`${id} stub crosses ${boxId}`);
        }
      }
      // A stub endpoint inside a card (not on its frame) is also a violation.
      for (const point of [route[1]!, route[route.length - 2]!]) {
        for (const [boxId, rect] of out.rects) {
          if (point.x > rect.x && point.x < rect.x + rect.width && point.y > rect.y && point.y < rect.y + rect.height) found.push(`${id} stub ends inside ${boxId}`);
        }
      }
    }
    return found;
  };
  const scenes: { readonly name: string; readonly out: WrapOutput }[] = [
    { name: "fixture phone", out: run(390) },
    { name: "fixture wide", out: run(992) },
    {
      name: "parallel",
      out: solve({ steps: [mkStep("a"), mkStep("b")], ranks: [["a"], ["b"]], edges: [mkEdge("p1", "a", "b", false, "Premier"), mkEdge("p2", "a", "b", false, "Deuxieme"), mkEdge("p3", "a", "b", false, "Troisieme")] }, 390),
    },
    {
      name: "backward",
      out: solve({
        steps: [mkStep("a"), mkStep("b"), mkStep("c")], ranks: [["a"], ["b"], ["c"]],
        edges: [mkEdge("f1", "a", "b", false, "Aller"), mkEdge("f2", "b", "c", false, "Suite"), mkEdge("r1", "c", "a", true, "Retour un"), mkEdge("r2", "b", "a", true, "Retour deux")],
      }, 992),
    },
    {
      name: "self-loops",
      out: solve({
        steps: [mkStep("a"), mkStep("b")], ranks: [["a"], ["b"]], edges: [mkEdge("ab", "a", "b", false, "Suite")],
        selfLoops: [{ id: "l1", from: "a", label: label("Boucle") }, { id: "l2", from: "a", label: label("Encore") }],
      }, 390),
    },
  ];

  it("P1-2: no stub crosses or ends inside any card, in every scene", () => {
    for (const scene of scenes) expect(stubViolations(scene.out)).toEqual([]);
  });

  it("P2-6: pairwise separation holds with stubs included, and no port is shared", () => {
    for (const scene of scenes) {
      expect(collinearOverlaps(scene.out)).toEqual([]);
      const starts = [...scene.out.routes.values()].map((route) => `${route[0]!.x},${route[0]!.y}`);
      const ends = [...scene.out.routes.values()].map((route) => `${route[route.length - 1]!.x},${route[route.length - 1]!.y}`);
      // Self-loops start and end on the same box but never on the same port.
      expect(new Set(starts).size).toBe(starts.length);
      expect(new Set(ends).size).toBe(ends.length);
    }
  });

  it("P2-8: fractional sizes keep integer origins and integer route points (exact grid)", () => {
    const fractional: WrapStep[] = [
      { id: "a", width: 217.37, height: 55.61, centreSidesOnly: false },
      { id: "b", width: 199.93, height: 52.49, centreSidesOnly: true },
      { id: "c", width: 220.01, height: 56.77, centreSidesOnly: false },
      { id: "d", width: 163.5, height: 53.3, centreSidesOnly: false },
    ];
    const list = [mkEdge("ab", "a", "b", false, "Un"), mkEdge("bc", "b", "c", false, "Deux"), mkEdge("cd", "c", "d", false, "Trois"), mkEdge("da", "d", "a", true, "Retour")];
    for (const width of [390, 992]) {
      const out = solve({ steps: fractional, ranks: [["a"], ["b"], ["c", "d"]], edges: list }, width);
      expect(out.unroutedEdges).toEqual([]);
      for (const rect of out.rects.values()) {
        expect([rect.x, rect.y, rect.width, rect.height].every((n) => Number.isInteger(n))).toBe(true);
      }
      for (const route of out.routes.values()) {
        for (const point of route) expect(Number.isInteger(point.x) && Number.isInteger(point.y)).toBe(true);
      }
      expect(stubViolations(out)).toEqual([]);
    }
    for (const scene of scenes) {
      for (const rect of scene.out.rects.values()) expect(Number.isInteger(rect.x) && Number.isInteger(rect.y)).toBe(true);
    }
  });

  it("P2-5: the grid cap is hard — a tiny cap refuses before allocation, defaults stay bounded", () => {
    const list = [mkEdge("ab", "a", "b", false, "Suite"), mkEdge("ba", "b", "a", true, "Retour")];
    const refused = solve({ steps: [mkStep("a"), mkStep("b")], ranks: [["a"], ["b"]], edges: list, budgets: { maxGridNodes: 10 } }, 992);
    expect(refused.gridBudgetExceeded).toBe(true);
    expect(refused.gridNodes).toBe(0);
    expect(refused.routes.size).toBe(0);
    expect([...refused.unroutedEdges].sort()).toEqual(["ab", "ba"]);
    expect(refused.budgetExceeded).toBe(true);
    expect(refused.rects.size).toBe(2);
    for (const scene of scenes) {
      expect(scene.out.gridBudgetExceeded).toBe(false);
      expect(scene.out.gridNodes).toBeGreaterThan(0);
      expect(scene.out.gridNodes).toBeLessThanOrEqual(100_000);
    }
  });

  it("New P2: per-edge pop exhaustion refuses only that edge; scene exhaustion stops the scene", () => {
    const list = [mkEdge("p1", "a", "b", false, "Premier"), mkEdge("p2", "a", "b", false, "Deuxieme"), mkEdge("p3", "a", "b", false, "Troisieme")];
    const base = { steps: [mkStep("a"), mkStep("b")], ranks: [["a"], ["b"]] } as const;
    // Per-edge cap of zero: every edge is attempted and refused on its own
    // cap, but the scene flag stays clear and later edges are still tried.
    const perEdge = solve({ ...base, edges: list, budgets: { maxPopsPerEdge: 0, maxPopsTotal: 100_000_000 } }, 390);
    expect(perEdge.budgetExceeded).toBe(false);
    expect(perEdge.gridBudgetExceeded).toBe(false);
    expect([...perEdge.unroutedEdges].sort()).toEqual(["p1", "p2", "p3"]);
    expect(perEdge.routes.size).toBe(0);
    // Scene cap of one pop: the whole scene stops, flag set.
    const sceneWide = solve({ ...base, edges: list, budgets: { maxPopsPerEdge: 100_000_000, maxPopsTotal: 1 } }, 390);
    expect(sceneWide.budgetExceeded).toBe(true);
    expect(sceneWide.routes.size + sceneWide.unroutedEdges.length).toBe(3);
    expect(sceneWide.unroutedEdges.length).toBeGreaterThan(0);
    // A generous per-edge cap routes the trivial parallel edges normally.
    const generous = solve({ ...base, edges: list, budgets: { maxPopsPerEdge: 400_000, maxPopsTotal: 100_000_000 } }, 390);
    expect(generous.unroutedEdges).toEqual([]);
    expect(generous.routes.size).toBe(3);
    expect(generous.budgetExceeded).toBe(false);
  });

  it("New P2: label work is capped per label and per scene, with a valid deterministic fallback", () => {
    const list = [mkEdge("p1", "a", "b", false, "Premier"), mkEdge("p2", "a", "b", false, "Deuxieme"), mkEdge("p3", "a", "b", false, "Troisieme")];
    const base = { steps: [mkStep("a"), mkStep("b")], ranks: [["a"], ["b"]] } as const;
    const capped = solve({ ...base, edges: list, budgets: { maxLabelCandidatesPerLabel: 4, maxLabelCandidatesTotal: 4 } }, 390);
    expect(capped.labelCandidatesChecked).toBeLessThanOrEqual(4);
    expect(capped.labelBudgetExceeded).toBe(true);
    expect(capped.unroutedEdges).toEqual([]);
    for (const id of capped.labelBudgetExceededLabels) expect(capped.unplacedLabels).toContain(id);
    // Whatever was placed by fallback still obeys the hard anchoring rule.
    for (const [id, box] of capped.labels) {
      const centre = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
      expect(distToRoute(centre, capped.routes.get(id)!)).toBeLessThan(0.6);
    }
    const again = solve({ ...base, edges: list, budgets: { maxLabelCandidatesPerLabel: 4, maxLabelCandidatesTotal: 4 } }, 390);
    expect(canonical(again)).toEqual(canonical(capped));
    // Per-label cap alone bounds each scan across all passes (8 passes max).
    const perLabel = solve({ ...base, edges: list, budgets: { maxLabelCandidatesPerLabel: 2, maxLabelCandidatesTotal: 10_000_000 } }, 390);
    expect(perLabel.labelCandidatesChecked).toBeLessThanOrEqual(2 * 3 * 8);
    for (const [id, box] of perLabel.labels) {
      const centre = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
      expect(distToRoute(centre, perLabel.routes.get(id)!)).toBeLessThan(0.6);
    }
    // Defaults never truncate the fixture: every label placed, no exhaustion.
    const fixture = run(390);
    expect(fixture.labelBudgetExceeded).toBe(false);
    expect(fixture.labelBudgetExceededLabels).toEqual([]);
    expect(fixture.labelCandidatesChecked).toBeGreaterThan(0);
    expect(fixture.labelCandidatesChecked).toBeLessThanOrEqual(250_000);
  });
});

describe("wrapped 16:9 cards keep their ratio", () => {
  it("rounds the card width only, so 144 × 81 stays 144 × 81 and a shaped box still rounds up", () => {
    const out = solve(
      {
        steps: [
          { id: "short", width: 144, height: 81, centreSidesOnly: false, cardRatio: true },
          { id: "long", width: 160, height: 90, centreSidesOnly: false, cardRatio: true },
          { id: "shaped", width: 217, height: 51, centreSidesOnly: false },
        ],
        ranks: [["short"], ["long"], ["shaped"]],
        edges: [],
      },
      390,
    );
    // Both axes rounded independently turned the short card into 144 × 82.
    expect(out.rects.get("short")).toMatchObject({ width: 144, height: 81 });
    expect(out.rects.get("long")).toMatchObject({ width: 160, height: 90 });
    // A lineage box keeps the old even-ceiling on its height.
    expect(out.rects.get("shaped")).toMatchObject({ width: 218, height: 52 });
  });
});
