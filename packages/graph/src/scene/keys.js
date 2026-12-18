// MIT · Studio port faea9376c


export const ONTOLOGY_LEVELS = { domain: 0, subDomain: 1, type: 2 };
export const GROUP_KIND = {
  ontology: "ontology",
  community: "community",
  type: "type",
  hierarchy: "hierarchy",
};
export function groupKeyForOntology(classId) {
  return `${GROUP_KIND.ontology}:${classId}`;
}

export function groupKeyForCommunity(communityKey) {
  return `${GROUP_KIND.community}:${communityKey}`;
}

export function groupKeyForType(typeName) {
  return `${GROUP_KIND.type}:${typeName}`;
}

export function groupKeyForHierarchy(forestKey, nodeId) {
  return `${GROUP_KIND.hierarchy}:${encodeURIComponent(forestKey)}:${nodeId}`;
}

export function parseHierarchyKey(key) {
  if (typeof key !== "string") return null;
  const prefix = `${GROUP_KIND.hierarchy}:`;
  if (!key.startsWith(prefix)) return null;
  const rest = key.slice(prefix.length);
  const sep = rest.indexOf(":");
  if (sep <= 0 || sep === rest.length - 1) return null;
  try {
    return { forestKey: decodeURIComponent(rest.slice(0, sep)), nodeId: rest.slice(sep + 1) };
  } catch { return null; }
}

export function splitGroupedKeys(grouped = []) {
  const ontologyClassIds = [];
  const communityKeys = [];
  const typeNames = [];
  const hierarchyRefs = [];
  const seenHierarchy = new Set();
  for (const key of grouped ?? []) {
    if (typeof key !== "string" || key.length === 0) continue;
    const sep = key.indexOf(":");
    if (sep < 0) continue;
    const kind = key.slice(0, sep);
    const rest = key.slice(sep + 1);
    if (rest.length === 0) continue;
    if (kind === GROUP_KIND.ontology) ontologyClassIds.push(rest);
    else if (kind === GROUP_KIND.community) communityKeys.push(rest);
    else if (kind === GROUP_KIND.type) typeNames.push(rest);
    else if (kind === GROUP_KIND.hierarchy) {
      const ref = parseHierarchyKey(key);
      if (ref && !seenHierarchy.has(key)) {
        seenHierarchy.add(key);
        hierarchyRefs.push(ref);
      }
    }
  }
  return {
    ontologyClassIds: uniqueStrings(ontologyClassIds),
    communityKeys: uniqueStrings(communityKeys),
    typeNames: uniqueStrings(typeNames),
    hierarchyRefs,
  };
}

export function uniqueStrings(values = []) {
  return [...new Set(values.filter((v) => typeof v === "string" && v.length > 0))];
}
