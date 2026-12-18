// MIT · Studio port faea9376c
import { uniqueStrings, GROUP_KIND, groupKeyForCommunity, groupKeyForOntology } from "../scene/keys.js";

function createDefaultGroupBy() {
  return { grouped: [] };
}

function createDefaultVisibility() {
  return { hidden: [], solo: [] };
}

export function createDefaultViewerState() {
  return {
    activeView: "workspace",
    query: "",
    selection: { types: [], communities: [], entities: [] },
    focusId: null,
    options: {
      showWeakLinks: true,
      timeCursor: null,
      groupBy: createDefaultGroupBy(),
      visibility: createDefaultVisibility(),
    },
  };
}
export const ENTITY_STATES = ["normal", "grouped", "hidden", "solo"];
function hasKnownNamespace(key) {
  return (
    typeof key === "string" &&
    (key.startsWith(`${GROUP_KIND.ontology}:`) ||
      key.startsWith(`${GROUP_KIND.community}:`) ||
      key.startsWith(`${GROUP_KIND.type}:`) ||
      key.startsWith(`${GROUP_KIND.hierarchy}:`))
  );
}

function normalizeGroupBy(options = {}) {
  const raw = options.groupBy ?? {};
  const keys = [];
  if (Array.isArray(raw.grouped)) {
    for (const k of raw.grouped) if (typeof k === "string") keys.push(k);
  }
  const axisOntologyIds =
    raw.ontology?.collapsedClassIds ??
    options.collapsedClassIds ??
    [];
  for (const id of axisOntologyIds) {
    if (typeof id === "string" && id.length > 0) keys.push(groupKeyForOntology(id));
  }
  const axisCommunityKeys = raw.community?.collapsedKeys ?? [];
  for (const k of axisCommunityKeys) {
    if (typeof k === "string" && k.length > 0) keys.push(groupKeyForCommunity(k));
  }
  return { grouped: uniqueStrings(keys) };
}

function normalizeVisibility(options = {}, groupedKeys = []) {
  const raw = options.visibility ?? {};
  const grouped = new Set(groupedKeys);
  const hidden = uniqueStrings(Array.isArray(raw.hidden) ? raw.hidden : []).filter(
    (k) => hasKnownNamespace(k) && !grouped.has(k),
  );
  const solo = uniqueStrings(Array.isArray(raw.solo) ? raw.solo : []).filter(hasKnownNamespace);
  return { hidden, solo };
}

export function normalizeViewerState(partial = {}) {
  const base = createDefaultViewerState();
  const sel = partial.selection ?? {};
  const next = {
    ...base,
    ...partial,
    selection: {
      types: uniqueStrings(sel.types ?? base.selection.types),
      communities: uniqueStrings(sel.communities ?? base.selection.communities),
      entities: uniqueStrings(sel.entities ?? base.selection.entities),
    },
    options: { ...base.options, ...(partial.options ?? {}) },
  };
  next.query = typeof next.query === "string" ? next.query : "";
  next.focusId = typeof next.focusId === "string" && next.focusId ? next.focusId : null;
  if (next.activeView !== "reconciliation" && next.activeView !== "answer") {
    next.activeView = "workspace";
  }
  next.options.showWeakLinks = Boolean(next.options.showWeakLinks);
  next.options.timeCursor =
    typeof next.options.timeCursor === "number" && Number.isFinite(next.options.timeCursor)
      ? next.options.timeCursor
      : null;
  next.options.groupBy = normalizeGroupBy(partial.options ?? {});
  next.options.visibility = normalizeVisibility(partial.options ?? {}, next.options.groupBy.grouped);
  delete next.options.showOntologyClasses;
  delete next.options.collapsedClassIds;
  if (next.focusId && !next.selection.entities.includes(next.focusId)) next.focusId = null;
  return next;
}
