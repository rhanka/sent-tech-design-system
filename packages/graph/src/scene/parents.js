// MIT · Studio port faea9376c


export function buildClassParentIndex(classHierarchies) {
  const parentById = new Map();
  const classIdByMemberId = new Map();
  const descendantClassIds = new Map();
  const hierarchies = classHierarchies?.hierarchies;
  if (!hierarchies || typeof hierarchies !== "object") {
    return { parentById, classIdByMemberId, descendantClassIds };
  }
  const childIdsByClass = new Map();
  for (const hierarchy of Object.values(hierarchies)) {
    const classesById = hierarchy?.classes_by_id;
    if (!classesById || typeof classesById !== "object") continue;
    for (const entry of Object.values(classesById)) {
      const id = typeof entry?.id === "string" ? entry.id : null;
      if (!id) continue;
      parentById.set(id, typeof entry.parent_id === "string" ? entry.parent_id : null);
      childIdsByClass.set(id, Array.isArray(entry.child_ids) ? entry.child_ids : []);
      if (Array.isArray(entry.member_ids)) {
        for (const memberId of entry.member_ids) {
          if (typeof memberId === "string" && !classIdByMemberId.has(memberId)) {
            classIdByMemberId.set(memberId, id);
            parentById.set(memberId, id);
          }
        }
      }
    }
  }
  function collectDescendants(classId, seen) {
    const cached = descendantClassIds.get(classId);
    if (cached) return cached;
    const out = new Set();
    if (seen.has(classId)) return out;
    seen.add(classId);
    for (const childId of childIdsByClass.get(classId) ?? []) {
      if (typeof childId !== "string") continue;
      out.add(childId);
      for (const deep of collectDescendants(childId, seen)) out.add(deep);
    }
    seen.delete(classId);
    descendantClassIds.set(classId, out);
    return out;
  }
  for (const classId of childIdsByClass.keys()) collectDescendants(classId, new Set());
  return { parentById, classIdByMemberId, descendantClassIds };
}

export function nearestVisibleAncestor(id, visibleIds, parentById) {
  let current = id;
  const guard = new Set();
  while (current != null && !guard.has(current)) {
    if (visibleIds.has(current)) return current;
    guard.add(current);
    current = parentById.get(current) ?? null;
  }
  return null;
}

export function edgeIsWeak(edge) {
  if (typeof edge?.weak === "boolean") return edge.weak;
  return (edge?.confidence ?? "EXTRACTED") !== "EXTRACTED";
}

export function edgeRelation(edge) {
  return edge?.relation ?? edge?.relation_type ?? "";
}

export function asArray(value) {
  if (Array.isArray(value)) return value;
  if (value == null) return [];
  return [value];
}
