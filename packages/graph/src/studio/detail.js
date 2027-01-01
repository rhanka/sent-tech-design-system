// Selected-entity detail projection and citations (lot 06).
// The host detail record (m.details[id]) is projected over the raw display
// fields of the displayed node only: it may override type, community,
// description, provisional state and references, never the raw record
// itself (properties keep reading dataset.graph, lot 03).
import { displayValue } from "../scene/fields.js";
import { citationsByFileFrom, nodeCommunity, nodeSourcePath, nodeType } from "../scene/index.js";
import { action, block, section, text, translate } from "./widgets.js";

function finite(value) {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function confidenceOf(node) {
  const value = node?.confidence ?? node?.confidence_score;
  if (finite(value) !== null) return value;
  return displayValue(value);
}

// Display fields of one entity: raw node first, host detail over it.
export function projectDetail(node, detail) {
  const hasDetail = detail !== null && typeof detail === "object";
  const description = hasDetail && "description" in detail
    ? (typeof detail.description === "string" && detail.description.trim() ? detail.description : null)
    : (typeof node?.description === "string" && node.description.trim() ? node.description : null);
  return {
    type: displayValue(detail?.type) ?? nodeType(node),
    community: displayValue(detail?.community_name) ?? nodeCommunity(node),
    status: displayValue(node?.status),
    confidence: confidenceOf(node),
    sourcePath: nodeSourcePath(node),
    description,
    provisional: hasDetail && detail.provisional === true,
    hasDetail,
  };
}

// Flat citation list in original order. A host references array (including
// empty) wins over inline references, which win over raw node citations.
// Each entry keeps its original index; its reference id is the record's own
// id when present, else <owner>#<one-based index> (the host's assignment).
export function detailReferences(node, detail) {
  const list = Array.isArray(detail?.references) ? detail.references
    : Array.isArray(node?.references) ? node.references
    : Array.isArray(node?.citations) ? node.citations
    : [];
  const owner = node?.id ?? "";
  return list.map((ref, index) => {
    const id = ref?.id !== null && ref?.id !== undefined && ref?.id !== ""
      ? String(ref.id) : `${owner}#${index + 1}`;
    return {
      id,
      index,
      source_file: displayValue(ref?.source_file ?? ref?.file) ?? displayValue(node?.source_file),
      page: ref?.page ?? null,
      section: displayValue(ref?.section),
      quote: displayValue(ref?.quote ?? ref?.excerpt),
    };
  });
}

// Passages grouped by file (descending count, then file), passages keeping
// their original index and reference id after grouping.
export function citationGroups(node, detail) {
  const references = detailReferences(node, detail);
  const byIndex = new Map(references.map((ref) => [ref.index, ref]));
  return citationsByFileFrom(references, node?.source_file ?? null).map((group) => ({
    ...group,
    passages: group.passages.map((passage) => ({ ...passage, id: byIndex.get(passage.index)?.id ?? String(passage.index) })),
  }));
}

// Declared total: host citationCount first, then (when the full list has
// arrived) the grouped count, then the raw node's declared count.
export function declaredCitationTotal(node, detail, groups) {
  const declared = finite(detail?.citationCount);
  if (declared !== null) return declared;
  if (Array.isArray(detail?.references)) return groups.reduce((n, g) => n + g.count, 0);
  const raw = finite(node?.citation_count) ?? finite(node?.citationCount);
  return raw !== null ? raw : groups.reduce((n, g) => n + g.count, 0);
}

// Source intent for the existing source intent. A fresh open uses entity
// scope; switching to another cited owner while a thread is open uses
// selection scope; reopening a passage of the same owner keeps its scope.
export function sourceValue(m, owner, id) {
  const open = m?.state?.source;
  const scope = !open ? "entity" : open.owner === owner ? (open.scope ?? "entity") : "selection";
  return { owner, id: String(id), scope };
}

function passageBlock(m, entity, passage) {
  const t = translate(m);
  const current = m.state?.source?.owner === entity.id && m.state.source.id === passage.id;
  const page = passage.page !== null && passage.page !== undefined && passage.page !== ""
    ? passage.page : null;
  return {
    ...block("card",
      passage.section && text(passage.section, "muted"),
      page !== null && text(`p.${page}`, "muted"),
      !passage.section && page === null && !passage.quote && text(t("(passage)", "(passage)"), "muted"),
      passage.quote && text(passage.quote),
      m.canOpen && action(
        t("View source", "Voir la source") + (page !== null ? ` · p.${page}` : ""),
        () => m.dispatch({ type: "source", value: sourceValue(m, entity.id, passage.id) }))),
    owner: entity.id,
    citeId: passage.id,
    citeKey: `${entity.id}#${passage.id}`,
    index: passage.index,
    current,
  };
}

// Native citations tree: one section per file holding its passages. The
// file holding the currently open passage starts expanded.
export function citationsWidget(m, ui, entity, detail, groups = citationGroups(entity, detail)) {
  const t = translate(m);
  const currentId = m.state?.source?.owner === entity.id ? m.state.source.id : null;
  // Reopening a passage (or jumping to another one) re-expands its file once,
  // even if the user collapsed it earlier; a manual collapse while that same
  // passage stays current is respected because ui.citedKey no longer changes.
  if (ui && ui.sections) {
    const citeKey = currentId !== null ? `${entity.id}#${currentId}` : null;
    if (citeKey !== ui.citedKey) {
      ui.citedKey = citeKey;
      const group = citeKey && groups.find((g) => g.passages.some((p) => p.id === currentId));
      if (group) ui.sections[`citations:${entity.id}:${group.file}`] = true;
    }
  }
  return block("stack",
    groups.length === 0
      ? text(t("No citations recorded.", "Aucune citation enregistrée."), "muted")
      : groups.map((group) => section(ui, `citations:${entity.id}:${group.file}`,
          `${group.file} · ${group.count}`,
          () => group.passages.map((passage) => passageBlock(m, entity, passage)),
          currentId !== null && group.passages.some((p) => p.id === currentId))));
}
