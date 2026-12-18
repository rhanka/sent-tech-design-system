// MIT · Studio port faea9376c
import { displayValue, nodeType } from "./fields.js";

export function isStrongEdge(edge) {
  const basis = displayValue(edge?.assertion_basis)?.toLowerCase();
  if (basis === "heuristic_guess" || basis === "document_inferred") return false;
  const conf = String(edge?.confidence ?? "EXTRACTED").toUpperCase();
  return conf === "EXTRACTED";
}

export function computeDegrees(nodes, edges, multigraph = false) {
  const neighbors = new Map(nodes.map(node => [node.id, new Set()]));
  for (const edge of edges) {
    if (edge.structural) continue;
    neighbors.get(edge.source)?.add(edge.target);
    neighbors.get(edge.target)?.add(edge.source);
  }
  return new Map([...neighbors].map(([id, adjacent]) => [id, adjacent.size]));
}
export const LABEL_DEGREE_FRACTION = 0.15;
export function computeGodClass(nodes, degree, maxDegree, hubTypes = []) {
  if (!(Number.isFinite(maxDegree) && maxDegree > 0)) return null;
  const threshold = LABEL_DEGREE_FRACTION * maxDegree;
  const byType = new Map();
  for (const node of nodes) {
    const type = nodeType(node);
    if (!type || !hubTypes.includes(type)) continue;
    const deg = degree.get(node.id) ?? 0;
    let rec = byType.get(type);
    if (!rec) byType.set(type, (rec = { maxDeg: 0, gateCount: 0 }));
    if (deg > rec.maxDeg) rec.maxDeg = deg;
    if (deg >= threshold) rec.gateCount += 1;
  }
  let best = null;
  let bestRec = null;
  for (const [type, rec] of byType) {
    if (
      bestRec === null ||
      rec.maxDeg > bestRec.maxDeg ||
      (rec.maxDeg === bestRec.maxDeg &&
        (rec.gateCount > bestRec.gateCount ||
          (rec.gateCount === bestRec.gateCount && best !== null && type < best)))
    ) {
      best = type;
      bestRec = rec;
    }
  }
  return best;
}
const RADIUS_RATIO = 4;
const HUB_GROWTH = 0.2;
export function weightForDegree(degree, maxDegree, sizedMaxDegree) {
  const max = Number.isFinite(maxDegree) && maxDegree > 0 ? maxDegree : 1;
  const deg = Number.isFinite(degree) ? degree : 0;
  const ratio = Math.min(1, Math.max(0, deg / max));
  const rOverRmin = 1 + (RADIUS_RATIO - 1) * ratio;
  const sizedMax =
    typeof sizedMaxDegree === "number" && Number.isFinite(sizedMaxDegree) && sizedMaxDegree > 0
      ? sizedMaxDegree
      : max;
  const hubT = Math.min(1, Math.max(0, deg / sizedMax));
  const boosted = rOverRmin * (1 + HUB_GROWTH * hubT);
  return boosted * boosted;
}

export function isBoxSceneShape(shape) {
  const value = String(shape ?? "").toLowerCase();
  return value === "box" || value === "roundedbox";
}
