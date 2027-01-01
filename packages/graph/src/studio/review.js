// Queue and pinned preview from ReconciliationView.svelte, faea9376c.
// Row identity is independent of both entity identifiers.
import {
  RECON_SUBGRAPH_DEPTH, RECON_SUBGRAPH_MAX_NODES, candidateSubgraph, candidateUnionSubgraph,
  buildScene, attachReconLayout, withReconcileEdge, reconTwinPinOffset, nodeLabel, nodeType,
} from "../scene/index.js";

function preview(graph, active, picked, profile, metrics) {
  const cap = { maxNodes: RECON_SUBGRAPH_MAX_NODES };
  if (picked.length > 1) {
    const pairs = picked.map(c => ({ candidate_id: c.leftId, canonical_id: c.rightId }));
    const union = candidateUnionSubgraph(graph, pairs, RECON_SUBGRAPH_DEPTH, cap);
    return {
      scene: attachReconLayout(buildScene(union, { profile })),
      selectedIds: [...new Set(picked.map(c => c.rightId))],
    };
  }
  if (!active) return { scene: buildScene({ nodes: [] }), selectedIds: [] };
  const { leftId, rightId } = active;
  const sub = candidateSubgraph(graph, leftId, rightId, RECON_SUBGRAPH_DEPTH, cap);
  const linked = withReconcileEdge(buildScene(sub, { profile }), leftId, rightId);
  const label = id => linked.nodes.find(n => n.id === id)?.label || id;
  const dx = reconTwinPinOffset(label(leftId), label(rightId), metrics);
  const focal = { shape: "roundedbox", forceBoxLabel: true };
  const nodes = linked.nodes.map(({ x, y, fx, fy, ...rest }) => {
    if (rest.id === leftId) return { ...rest, ...focal, fx: 360 - dx, fy: 280 };
    if (rest.id === rightId) return { ...rest, ...focal, fx: 360 + dx, fy: 280 };
    return rest;
  });
  const laidOut = attachReconLayout({ ...linked, nodes });
  // Keep the pair's neighbours in frame: clamp every non-focal node into a
  // box around the pair centre so no link runs off toward nothing and the
  // opening fit contains the pair and its neighbours.
  const centreX = 360, centreY = 280, maxDx = 260, maxDy = 170;
  const kept = (laidOut.nodes ?? []).map(node => {
    if (node.id === leftId || node.id === rightId) return node;
    const x = Math.max(centreX - maxDx, Math.min(centreX + maxDx, node.x ?? centreX));
    const y = Math.max(centreY - maxDy, Math.min(centreY + maxDy, node.y ?? centreY));
    return { ...node, x, y, fx: x, fy: y };
  });
  return { scene: { ...laidOut, nodes: kept }, selectedIds: [leftId, rightId] };
}

export function reviewProjection(dataset, graph, index) {
  const rows = dataset.queue?.items ?? [];
  const order = new Map(dataset.profile?.typeOrder?.map((t, i) => [t, i]));
  const label = id => index.has(id) ? nodeLabel(index.get(id)) : id;
  let key, cached;
  return (state, metrics) => {
    const q = state.reviewQuery.trim().toLowerCase();
    const filtered = rows.filter(c =>
      [c.leftId, c.rightId, label(c.leftId), label(c.rightId), ...c.shared_terms ?? []]
        .some(term => term.toLowerCase().includes(q)));
    const alternatives = new Map();
    const entities = filtered.filter(c => {
      if (c.ambiguousGroup == null) return true;
      if (!alternatives.has(c.ambiguousGroup)) alternatives.set(c.ambiguousGroup, []);
      alternatives.get(c.ambiguousGroup).push(c);
      return false;
    });
    const buckets = new Map();
    for (const c of entities) {
      const type = nodeType(index.get(c.leftId)) ?? nodeType(index.get(c.rightId)) ?? "—";
      if (!buckets.has(type)) buckets.set(type, []);
      buckets.get(type).push(c);
    }
    const groups = [...buckets].sort(([a], [b]) =>
      (order.get(a) ?? 999) - (order.get(b) ?? 999) || a.localeCompare(b));
    const picked = entities.filter(c => state.checked.includes(c.rowId));
    const active = filtered.find(c => c.rowId === state.active) ?? groups[0]?.[1][0];
    const signature = JSON.stringify([active?.rowId, picked.map(c => c.rowId), metrics?.pixelRatio]);
    if (key !== signature) {
      key = signature;
      cached = preview(graph, active?.ambiguousGroup != null ? undefined : active, picked, dataset.profile, metrics);
    }
    return { ...cached, groups, alternatives: [...alternatives], entities, filtered, active, label, picked, page: dataset.queue ?? null };
  };
}
