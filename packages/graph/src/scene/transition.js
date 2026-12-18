// MIT · Studio port faea9376c


export const GROUP_FAN_GOLDEN_ANGLE = 2.399963229728653;
export function resolveGroupFolds({ nodeIds, positions, anchors, nodeIndexById } = {}) {
  if (!nodeIds?.length || !positions || !(anchors instanceof Map) || anchors.size === 0) {
    return null;
  }
  const idx = nodeIndexById instanceof Map ? nodeIndexById : new Map(nodeIds.map((id, i) => [id, i]));
  const foldingSet = new Set();
  const groupMembers = new Map();
  for (const [childId, groupId] of anchors) {
    const i = idx.get(childId);
    if (!Number.isInteger(i)) continue;
    foldingSet.add(i);
    let members = groupMembers.get(groupId);
    if (!members) {
      members = [];
      groupMembers.set(groupId, members);
    }
    members.push(i);
  }
  if (foldingSet.size === 0) return null;
  const anchorPosByGroup = new Map();
  for (const [groupId, members] of groupMembers) {
    const gi = idx.get(groupId);
    if (Number.isInteger(gi)) {
      anchorPosByGroup.set(groupId, {
        x: positions[gi * 2] ?? 0,
        y: positions[gi * 2 + 1] ?? 0,
      });
    } else {
      let sx = 0;
      let sy = 0;
      for (const i of members) {
        sx += positions[i * 2] ?? 0;
        sy += positions[i * 2 + 1] ?? 0;
      }
      anchorPosByGroup.set(groupId, { x: sx / members.length, y: sy / members.length });
    }
  }
  return { foldingSet, groupMembers, anchorPosByGroup };
}

export function carryScenePositions({ nodeIds, positions, edges, carriedPosById, placedPosById } = {}) {
  if (!nodeIds?.length || !positions || positions.length < nodeIds.length * 2) return null;
  const carried = carriedPosById instanceof Map ? carriedPosById : new Map();
  const placed = placedPosById instanceof Map ? placedPosById : new Map();
  const out = new Float32Array(positions);
  const isPlaced = new Array(nodeIds.length).fill(false);
  for (let i = 0; i < nodeIds.length; i += 1) {
    const id = nodeIds[i];
    const p = placed.get(id) ?? carried.get(id);
    if (p && Number.isFinite(p.x) && Number.isFinite(p.y)) {
      out[i * 2] = p.x;
      out[i * 2 + 1] = p.y;
      isPlaced[i] = true;
    }
  }
  if (edges && edges.length) {
    const neighbours = new Map();
    const addNeighbour = (a, b) => {
      let list = neighbours.get(a);
      if (!list) {
        list = [];
        neighbours.set(a, list);
      }
      list.push(b);
    };
    const edgeCount = Math.floor(edges.length / 2);
    for (let e = 0; e < edgeCount; e += 1) {
      const a = edges[e * 2];
      const b = edges[e * 2 + 1];
      if (!Number.isInteger(a) || !Number.isInteger(b)) continue;
      addNeighbour(a, b);
      addNeighbour(b, a);
    }
    for (let i = 0; i < nodeIds.length; i += 1) {
      if (isPlaced[i]) continue;
      const nbrs = neighbours.get(i);
      if (!nbrs || nbrs.length === 0) continue;
      let sx = 0;
      let sy = 0;
      let count = 0;
      for (const j of nbrs) {
        if (!isPlaced[j]) continue;
        sx += out[j * 2];
        sy += out[j * 2 + 1];
        count += 1;
      }
      if (count > 0) {
        out[i * 2] = sx / count;
        out[i * 2 + 1] = sy / count;
      }
    }
  }
  return out;
}

export function goldenAngleFan({ anchor, childIds, spacing, cap = Infinity } = {}) {
  const out = new Map();
  const ids = childIds ? [...childIds].sort() : [];
  const ax = Number.isFinite(anchor?.x) ? anchor.x : 0;
  const ay = Number.isFinite(anchor?.y) ? anchor.y : 0;
  const s = Number.isFinite(spacing) && spacing > 0 ? spacing : 1;
  const maxR = Number.isFinite(cap) ? cap : Infinity;
  for (let j = 0; j < ids.length; j += 1) {
    const angle = j * GROUP_FAN_GOLDEN_ANGLE;
    const radius = Math.min(s * Math.sqrt(j + 1), maxR);
    out.set(ids[j], { x: ax + radius * Math.cos(angle), y: ay + radius * Math.sin(angle) });
  }
  return out;
}
