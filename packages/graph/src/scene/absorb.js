// MIT · Studio port faea9376c


function allClassEntries(classHierarchies) {
  const out = [];
  const hierarchies = classHierarchies?.hierarchies;
  if (!hierarchies || typeof hierarchies !== "object") return out;
  for (const h of Object.values(hierarchies)) {
    const classes = h?.classes_by_id;
    if (!classes || typeof classes !== "object") continue;
    for (const entry of Object.values(classes)) {
      if (typeof entry?.id === "string") out.push(entry);
    }
  }
  return out;
}

function classParentMap(classHierarchies) {
  const parent = new Map();
  for (const entry of allClassEntries(classHierarchies)) {
    parent.set(entry.id, typeof entry.parent_id === "string" ? entry.parent_id : null);
  }
  return parent;
}

export function classIdsAtLevel(classHierarchies, level) {
  return allClassEntries(classHierarchies)
    .filter((e) => (e.level ?? 0) === level)
    .map((e) => e.id);
}

export function typeNamesInTaxonomy(classHierarchies) {
  const seen = new Set();
  const out = [];
  for (const entry of allClassEntries(classHierarchies)) {
    for (const t of entry.member_node_types ?? []) {
      if (typeof t === "string" && t.length > 0 && !seen.has(t)) {
        seen.add(t);
        out.push(t);
      }
    }
  }
  return out;
}

function absorbingAncestor(classId, checkedClassIds, parentMap) {
  let current = parentMap.get(classId) ?? null;
  const guard = new Set();
  while (current != null && !guard.has(current)) {
    if (checkedClassIds.has(current)) return current;
    guard.add(current);
    current = parentMap.get(current) ?? null;
  }
  return null;
}

export function ontologyAbsorption(classHierarchies, checkedClassIds = new Set()) {
  const checked = new Set(checkedClassIds);
  const parentMap = classParentMap(classHierarchies);
  const labelById = new Map();
  for (const entry of allClassEntries(classHierarchies)) {
    labelById.set(
      entry.id,
      typeof entry.label === "string" && entry.label
        ? entry.label
        : String(entry.id).replace(/^class:/, ""),
    );
  }
  const out = new Map();
  for (const entry of allClassEntries(classHierarchies)) {
    const by = absorbingAncestor(entry.id, checked, parentMap);
    out.set(entry.id, {
      absorbed: by != null,
      byId: by,
      byLabel: by != null ? (labelById.get(by) ?? null) : null,
    });
  }
  return out;
}

export function ontologyLevelState({
  classHierarchies,
  level,
  checkedOntologyIds = new Set(),
  checkedTypeNames = new Set(),
} = {}) {
  if (level === 2) {
    const members = typeNamesInTaxonomy(classHierarchies);
    const checked = new Set(checkedTypeNames);
    const done = members.filter((m) => checked.has(m)).length;
    return { state: stateOf(done, members.length), done, total: members.length, members };
  }
  const checked = new Set(checkedOntologyIds);
  const parentMap = classParentMap(classHierarchies);
  const members = classIdsAtLevel(classHierarchies, level).filter(
    (id) => absorbingAncestor(id, checked, parentMap) == null,
  );
  const done = members.filter((id) => checked.has(id)).length;
  return { state: stateOf(done, members.length), done, total: members.length, members };
}

function stateOf(done, total) {
  if (total === 0 || done === 0) return "none";
  if (done >= total) return "all";
  return "partial";
}

export function levelButtonView(levelState) {
  const { state, done, total } = levelState ?? { state: "none", done: 0, total: 0 };
  if (state === "all") {
    return { variant: "primary", ariaPressed: "true", showBadge: false, badge: null };
  }
  if (state === "partial") {
    return {
      variant: "secondary",
      ariaPressed: "false",
      showBadge: true,
      badge: `${done}/${total}`,
    };
  }
  return { variant: "secondary", ariaPressed: "false", showBadge: false, badge: null };
}
