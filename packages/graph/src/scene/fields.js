// MIT · Studio port faea9376c


export function graphEdges(graph) {
  if (!graph) return [];
  return graph.edges ?? graph.links ?? [];
}

export function graphNodes(graph) {
  return graph?.nodes ?? [];
}

export function displayValue(value) {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed ? trimmed : null;
}

export function finiteNumber(value) {
  return typeof value === "number" && Number.isFinite(value);
}

export function citationPage(page) {
  if (finiteNumber(page)) return page;
  if (typeof page !== "string") return null;
  const parsed = Number.parseInt(page, 10);
  return Number.isFinite(parsed) ? parsed : null;
}

export function copyOwnFields(source, target, fields) {
  if (!source || typeof source !== "object") return;
  for (const field of fields) {
    if (Object.prototype.hasOwnProperty.call(source, field) && source[field] !== undefined) {
      target[field] = source[field];
    }
  }
}
export const NODE_PROFILE_FIELDS = [
  "t", "t_end",
  "status",
  "ontology_status",
  "review_status",
  "assertion_basis",
  "derivation_method",
  "confidence_score",
  "evidence_refs",
  "canonical_id",
  "registry_id",
  "registry_record_id",
  "entity_url",
  "source_file",
  "source_location",
  "community",
  "community_name",
  "parent_id",
  "child_ids",
  "level",
  "code",
  "hierarchy_id",
  "hierarchy_ids",
  "badges",
  "documents",
  "ontology_node_kind",
  "ontology_class_id",
  "community_node_kind",
  "community_key",
  "type_node_kind",
  "type_name",
  "collapsed",
  "hidden_node_count",
  "internal_edge_count",
];
export const EDGE_PROFILE_FIELDS = [
  "t", "t_end",
  "assertion_basis",
  "review_status",
  "status",
  "ontology_status",
  "derivation_method",
  "confidence_score",
  "evidence_refs",
  "hierarchy_id",
  "structural",
  "ontology_edge_kind",
];
export function nodeLabel(node) {
  return (
    displayValue(node?.label) ??
    displayValue(node?.title) ??
    displayValue(node?.name) ??
    String(node?.id ?? "")
  );
}

export function nodeType(node) {
  return (
    displayValue(node?.node_type) ??
    displayValue(node?.type) ??
    displayValue(node?.kind) ??
    displayValue(node?.file_type)
  );
}

export function nodeGroup(node) {
  const community =
    displayValue(node?.community_name) ??
    (typeof node?.community === "number" ? `community:${node.community}` : null);
  if (community) return community;
  return nodeType(node) ?? undefined;
}
export const compareCodeUnits = (a, b) => a < b ? -1 : a > b ? 1 : 0;
