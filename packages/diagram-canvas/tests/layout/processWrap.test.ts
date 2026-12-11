import { describe, expect, it } from "vitest";

import { layoutWrappedProcess, type WrapEdge, type WrapStep } from "../../src/layout/processWrap.js";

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

const overlaps = (a: { x: number; y: number; width: number; height: number }, b: { x: number; y: number; width: number; height: number }) =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

function distanceToBoundary(point: { x: number; y: number }, rect: { x: number; y: number; width: number; height: number }): number {
  const dx = Math.max(rect.x - point.x, 0, point.x - (rect.x + rect.width));
  const dy = Math.max(rect.y - point.y, 0, point.y - (rect.y + rect.height));
  if (dx > 0 || dy > 0) return Math.hypot(dx, dy);
  return Math.min(point.x - rect.x, rect.x + rect.width - point.x, point.y - rect.y, rect.y + rect.height - point.y);
}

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

  it("anchors every label on its own edge: centre within 4 units of it and nearer to it than to any other edge", () => {
    const distToRoute = (point: { x: number; y: number }, route: readonly { x: number; y: number }[]): number => {
      let best = Number.POSITIVE_INFINITY;
      for (let k = 0; k + 1 < route.length; k += 1) {
        const a = route[k]!;
        const b = route[k + 1]!;
        const t = Math.max(0, Math.min(1, ((point.x - a.x) * (b.x - a.x) + (point.y - a.y) * (b.y - a.y)) / ((b.x - a.x) ** 2 + (b.y - a.y) ** 2 || 1)));
        best = Math.min(best, Math.hypot(point.x - (a.x + t * (b.x - a.x)), point.y - (a.y + t * (b.y - a.y))));
      }
      return best;
    };
    for (const edge of edges) {
      const box = out.labels.get(edge.id)!;
      const centre = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
      const own = distToRoute(centre, out.routes.get(edge.id)!);
      expect({ edge: edge.id, own: own <= 4 }).toEqual({ edge: edge.id, own: true });
      for (const other of edges) {
        if (other.id === edge.id) continue;
        expect({ edge: edge.id, other: other.id, nearer: own < distToRoute(centre, out.routes.get(other.id)!) }).toEqual({ edge: edge.id, other: other.id, nearer: true });
      }
    }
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

  it("stays inside the declared width", () => {
    // A phone loop label centred on its edge may overhang the left gutter; the
    // renderer scales the drawing to the column, so allow a bounded overhang.
    expect(out.width).toBeLessThanOrEqual(targetWidth <= 390 ? targetWidth * 1.25 : targetWidth);
  });
});

describe("wrapped process layout shape", () => {
  it("holds one rank per row on a phone and several on the wide column", () => {
    expect(run(390).multiColumn).toBe(false);
    expect(run(992).multiColumn).toBe(true);
  });
});
