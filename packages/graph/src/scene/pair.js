// MIT · Studio port faea9376c
import { graphEdges } from "./fields.js";
import { indexNodes } from "./indexes.js";

export const RECON_SUBGRAPH_DEPTH = 3;
export const RECON_SUBGRAPH_MAX_NODES = 160;
export function candidateSubgraph(
  graph,
  idA,
  idB,
  hops = 1,
  { maxNodes = RECON_SUBGRAPH_MAX_NODES } = {},
) {
  const idx = indexNodes(graph);
  const edges = graphEdges(graph);
  const keep = new Set();
  for (const a of [idA, idB]) {
    if (a != null && idx.has(a)) keep.add(a);
  }
  const cap = Number.isFinite(maxNodes) ? Math.max(keep.size, maxNodes) : Infinity;
  let frontier = new Set(keep);
  for (let h = 0; h < Math.max(0, hops); h++) {
    if (keep.size >= cap) break;
    const next = new Set();
    for (const e of edges) {
      const s = e?.source, t = e?.target;
      if (frontier.has(s) && t != null && idx.has(t) && !keep.has(t)) next.add(t);
      if (frontier.has(t) && s != null && idx.has(s) && !keep.has(s)) next.add(s);
    }
    for (const n of next) {
      if (keep.size >= cap) break;
      keep.add(n);
    }
    frontier = next;
    if (next.size === 0) break;
  }
  const nodes = [...keep].map((id) => idx.get(id)).filter(Boolean);
  const links = edges.filter((e) => keep.has(e?.source) && keep.has(e?.target));
  return { ...(graph?.multigraph === true ? { multigraph: true } : {}), nodes, links };
}

export function candidateUnionSubgraph(
  graph,
  pairs,
  hops = RECON_SUBGRAPH_DEPTH,
  { maxNodes = RECON_SUBGRAPH_MAX_NODES } = {},
) {
  const idx = indexNodes(graph);
  const edges = graphEdges(graph);
  const keep = new Set();
  const fold = new Map();
  for (const p of pairs ?? []) {
    const canon = p?.canonical_id;
    const cand = p?.candidate_id;
    if (canon != null && idx.has(canon)) keep.add(canon);
    if (cand != null && idx.has(cand)) {
      keep.add(cand);
      if (canon != null && idx.has(canon)) fold.set(cand, canon);
    }
  }
  const cap = Number.isFinite(maxNodes) ? Math.max(keep.size, maxNodes) : Infinity;
  let frontier = new Set(keep);
  for (let h = 0; h < Math.max(0, hops); h++) {
    if (keep.size >= cap) break;
    const next = new Set();
    for (const e of edges) {
      const s = e?.source, t = e?.target;
      if (frontier.has(s) && t != null && idx.has(t) && !keep.has(t)) next.add(t);
      if (frontier.has(t) && s != null && idx.has(s) && !keep.has(s)) next.add(s);
    }
    for (const n of next) {
      if (keep.size >= cap) break;
      keep.add(n);
    }
    frontier = next;
    if (next.size === 0) break;
  }
  const rep = (id) => fold.get(id) ?? id;
  const nodes = [...keep]
    .filter((id) => !fold.has(id))
    .map((id) => idx.get(id))
    .filter(Boolean);
  const seen = new Set();
  const links = [];
  for (const e of edges) {
    if (!keep.has(e?.source) || !keep.has(e?.target)) continue;
    const s = rep(e.source), t = rep(e.target);
    if (s === t) continue;
    const rel = e.relation ?? e.relation_type ?? "";
    const key = JSON.stringify([s, t, rel]);
    if (seen.has(key)) continue;
    seen.add(key);
    links.push({ ...e, source: s, target: t });
  }
  return { ...(graph?.multigraph === true ? { multigraph: true } : {}), nodes, links, fold };
}

export function withReconcileEdge(scene, idA, idB) {
  if (!scene || !idA || !idB) return scene;
  const ids = new Set((scene.nodes ?? []).map((n) => n.id));
  if (!ids.has(idA) || !ids.has(idB)) return scene;
  const exists = (scene.edges ?? []).some(
    (e) =>
      (e.source === idA && e.target === idB) || (e.source === idB && e.target === idA),
  );
  if (exists) return scene;
  return {
    ...scene,
    edges: [
      ...(scene.edges ?? []),
      {
        source: idA,
        target: idB,
        relation: "≈ reconcile",
        reconcile: true,
        emphasis: true,
        width: 3,
        dash: "solid",
      },
    ],
  };
}
