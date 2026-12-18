// MIT · Studio port faea9376c
import { graphEdges, graphNodes, nodeGroup, compareCodeUnits } from "./fields.js";
import { graphIndex, nodeCommunity } from "./indexes.js";
import { colorForGroup } from "./color.js";

function normalizeServerGroups(serverCounts) {
  if (!serverCounts) return null;
  const groups = Array.isArray(serverCounts) ? serverCounts : serverCounts.groups;
  if (!Array.isArray(groups) || groups.length === 0) return null;
  const out = [];
  for (const g of groups) {
    if (!g || g.key == null) continue;
    const count = typeof g.count === "number" ? g.count : Number(g.count);
    if (!Number.isFinite(count)) continue;
    out.push({ key: String(g.key), count });
  }
  return out.length > 0 ? out : null;
}

export function groupCounts(graph, keyFn, serverCounts = null) {
  const serverGroups = normalizeServerGroups(serverCounts);
  if (serverGroups) {
    return serverGroups
      .map(({ key, count }) => ({ key: String(key), count }))
      .sort((a, b) => b.count - a.count || compareCodeUnits(a.key, b.key));
  }
  const counts = new Map();
  for (const node of graphNodes(graph)) {
    const key = keyFn(node);
    if (key === undefined || key === null || key === "") continue;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return [...counts.entries()]
    .map(([key, count]) => ({ key: String(key), count }))
    .sort((a, b) => b.count - a.count || compareCodeUnits(a.key, b.key));
}

function computeCommunityStats(graph, palette) {
  const nodes = graphNodes(graph);
  const ids = new Set(nodes.map((n) => n.id));
  const deg = new Map();
  for (const e of graphEdges(graph)) {
    if (!ids.has(e.source) || !ids.has(e.target)) continue;
    deg.set(e.source, (deg.get(e.source) ?? 0) + 1);
    deg.set(e.target, (deg.get(e.target) ?? 0) + 1);
  }
  const byComm = new Map();
  let isolatedCount = 0;
  for (const node of nodes) {
    const key = nodeCommunity(node);
    const live = (deg.get(node.id) ?? 0) > 0;
    if (key === undefined || key === null || key === "") {
      if (!live) isolatedCount += 1;
      continue;
    }
    const rec = byComm.get(key) ?? { count: 0, live: false, group: nodeGroup(node) };
    rec.count += 1;
    if (live) rec.live = true;
    byComm.set(key, rec);
  }
  const liveList = [];
  for (const [key, rec] of byComm) {
    if (rec.live) {
      const groupKey = rec.group ?? key;
      liveList.push({
        key: String(key),
        count: rec.count,
        color: colorForGroup(groupKey, palette),
        groupKey: String(groupKey),
      });
    } else {
      isolatedCount += rec.count;
    }
  }
  liveList.sort((a, b) => b.count - a.count || compareCodeUnits(a.key, b.key));
  return { live: liveList, isolatedCount, liveCount: liveList.length };
}

export function communityStats(graph, palette) {
  if (!graph) return computeCommunityStats(graph);
  const idx = graphIndex(graph);
  if (palette?.length) {
    idx.palettes ??= new WeakMap();
    if (!idx.palettes.has(palette)) idx.palettes.set(palette, computeCommunityStats(graph, palette));
    return idx.palettes.get(palette);
  }
  if (!idx.communityStats) idx.communityStats = computeCommunityStats(graph);
  return idx.communityStats;
}
