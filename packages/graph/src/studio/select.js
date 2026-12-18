// MIT · Studio port faea9376c
import { uniqueStrings } from "../scene/keys.js";
import { normalizeViewerState } from "./state.js";

export function toggleIn(list, value) {
  const set = new Set(list);
  if (set.has(value)) set.delete(value);
  else set.add(value);
  return [...set];
}

export function toggleType(state, type) {
  return normalizeViewerState({
    ...state,
    selection: { ...state.selection, types: toggleIn(state.selection.types, type) },
  });
}

export function toggleCommunity(state, community) {
  return normalizeViewerState({
    ...state,
    selection: { ...state.selection, communities: toggleIn(state.selection.communities, community) },
  });
}

export function toggleEntity(state, id) {
  const has = state.selection.entities.includes(id);
  const entities = toggleIn(state.selection.entities, id);
  const focusId = has ? (state.focusId === id ? null : state.focusId) : id;
  return normalizeViewerState({
    ...state,
    selection: { ...state.selection, entities },
    focusId,
  });
}

export function toggleEntitySet(state, ids) {
  const list = uniqueStrings(ids);
  if (list.length === 0) return normalizeViewerState(state);
  const current = new Set(state.selection.entities);
  const allSelected = list.every((id) => current.has(id));
  let focusId = state.focusId;
  if (allSelected) {
    for (const id of list) current.delete(id);
    if (focusId && list.includes(focusId)) focusId = null;
  } else {
    const firstAdded = list.find((id) => !current.has(id));
    for (const id of list) current.add(id);
    if (firstAdded) focusId = firstAdded;
  }
  return normalizeViewerState({
    ...state,
    selection: { ...state.selection, entities: [...current] },
    focusId,
  });
}

export function focusEntity(state, id) {
  const entities = state.selection.entities.includes(id)
    ? state.selection.entities
    : [...state.selection.entities, id];
  return normalizeViewerState({
    ...state,
    selection: { ...state.selection, entities },
    focusId: id,
  });
}

export function setFocus(state, id) {
  if (!id) return normalizeViewerState({ ...state, focusId: null });
  return focusEntity(state, id);
}

export function clearSelection(state) {
  return normalizeViewerState({
    ...state,
    selection: { types: [], communities: [], entities: [] },
    focusId: null,
  });
}

export function setActiveView(state, view) {
  return normalizeViewerState({ ...state, activeView: view });
}

export function setQuery(state, query) {
  return normalizeViewerState({ ...state, query });
}

export function setShowWeakLinks(state, value) {
  return normalizeViewerState({
    ...state,
    options: { ...state.options, showWeakLinks: Boolean(value) },
  });
}

export function setTimeCursor(state, value) {
  const t = typeof value === "number" && Number.isFinite(value) ? value : null;
  return normalizeViewerState({
    ...state,
    options: { ...state.options, timeCursor: t },
  });
}
