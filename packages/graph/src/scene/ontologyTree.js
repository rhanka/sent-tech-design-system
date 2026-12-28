// MIT · Studio port faea9376c


export const TAXONOMY_MIN_COVERAGE = 0.5;
export const CLASS_HIERARCHIES_SCHEMA = "ontology_class_hierarchies_v1";
export const SCENE_HIERARCHIES_SCHEMA = "engram_scene_hierarchies_v1";
function declaresClassSchema(doc) {
  const declared = doc?.schema;
  // The pinned Studio bundle predates the class hierarchy schema rename.
  return declared == null || typeof declared === "string" &&
    (declared === CLASS_HIERARCHIES_SCHEMA || declared.endsWith("_" + CLASS_HIERARCHIES_SCHEMA));
}

function isForestEntry(h) {
  if (!h || typeof h !== "object" || Array.isArray(h)) return false;
  return Array.isArray(h.root_ids) || (h.nodes_by_id != null && typeof h.nodes_by_id === "object");
}

export function taxonomyCoveredCount(hierarchy, countByType) {
  const seen = new Set();
  let covered = 0;
  for (const cls of Object.values(hierarchy?.classes_by_id ?? {})) {
    for (const t of cls.member_node_types ?? []) {
      if (seen.has(t)) continue;
      seen.add(t);
      covered += countByType.get(t) ?? 0;
    }
  }
  return covered;
}

export function selectTaxonomyHierarchy(hierarchies, countByType, total) {
  if (!hierarchies || total <= 0) return null;
  const ids = Object.keys(hierarchies);
  const ordered = ids;
  for (const id of ordered) {
    const h = hierarchies[id];
    if (!h?.classes_by_id || !h.root_class_ids?.length) continue;
    const hasLeafTypes = Object.values(h.classes_by_id).some(
      (c) => (c.member_node_types?.length ?? 0) > 0,
    );
    if (!hasLeafTypes) continue;
    if (taxonomyCoveredCount(h, countByType) / total >= TAXONOMY_MIN_COVERAGE) return h;
  }
  return null;
}

export function buildForestList(sceneHierarchies) {
  const schema = sceneHierarchies?.schema;
  if (schema != null && schema !== SCENE_HIERARCHIES_SCHEMA) return [];
  const hs = sceneHierarchies?.hierarchies;
  if (!hs || typeof hs !== "object") return [];
  return Object.entries(hs)
    .filter(([, h]) => isForestEntry(h))
    .map(([key, h]) => ({
      key,
      label: key.replace(/_/g, " "),
      hierarchy: h,
      rootIds: Array.isArray(h?.root_ids) ? h.root_ids : [],
      nodeCount: h?.nodes_by_id ? Object.keys(h.nodes_by_id).length : 0,
      orphanCount: Array.isArray(h?.orphan_ids) ? h.orphan_ids.length : 0,
      danglingCount: typeof h?.dangling_arc_count === "number" ? h.dangling_arc_count : 0,
    }));
}

export function buildOntologyTree(typeList, classHierarchies, forestList = [], rootOrder = []) {
  if (!declaresClassSchema(classHierarchies)) return null;
  const countByType = new Map(typeList.map((t) => [t.key, t.count]));
  const total = typeList.reduce((n, t) => n + t.count, 0);
  const h = selectTaxonomyHierarchy(classHierarchies?.hierarchies, countByType, total);
  if (!h) return null;
  const classes = h.classes_by_id;
  const labelOf = (id) => classes[id]?.label || String(id).replace(/^class:/, "");
  const forestFor = (key) => forestList.find((f) => f.key === key) ?? null;
  const seenTypes = new Set();
  const forestsUsed = new Set();
  const walked = new Set();
  function buildClass(classId) {
    if (walked.has(classId)) return null;
    walked.add(classId);
    const cls = classes[classId];
    if (!cls) return null;
    const types = (cls.member_node_types ?? []).map((t) => {
      seenTypes.add(t);
      return { key: t, count: countByType.get(t) ?? 0 };
    });
    const forests = (cls.member_hierarchies ?? [])
      .map((key) => {
        const forest = forestFor(key);
        if (forest) forestsUsed.add(key);
        return forest;
      })
      .filter(Boolean);
    const subs = (cls.child_ids ?? []).map(buildClass).filter(Boolean);
    const count =
      types.reduce((n, t) => n + t.count, 0) + subs.reduce((n, s) => n + s.count, 0);
    return { id: classId, label: labelOf(classId), types, forests, subs, count };
  }
  const roots = (h.root_class_ids ?? [])
    .map(buildClass)
    .filter((d) => d && (d.types.length || d.forests.length || d.subs.length));
  roots.sort((a, b) => {
    const ia = rootOrder.indexOf(a.label);
    const ib = rootOrder.indexOf(b.label);
    const ra = ia < 0 ? rootOrder.length : ia;
    const rb = ib < 0 ? rootOrder.length : ib;
    return ra - rb || a.label.localeCompare(b.label);
  });
  const other = typeList.filter((t) => !seenTypes.has(t.key) && t.key !== "OntologyClass");
  if (other.length) {
    const types = other.map((t) => ({ key: t.key, count: t.count }));
    roots.push({
      id: "__other__",
      label: "Other",
      count: types.reduce((n, t) => n + t.count, 0),
      types,
      forests: [],
      subs: [],
    });
  }
  for (const forest of forestList.filter((f) => !forestsUsed.has(f.key))) {
    roots.push({
      id: `__hierarchy__:${forest.key}`,
      label: forest.label,
      count: forest.nodeCount,
      types: [],
      forests: [forest],
      subs: [],
    });
  }
  return roots;
}
