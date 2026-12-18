// MIT · Studio port faea9376c
import { ENTITY_STATES, normalizeViewerState } from "./state.js";

export function displayedEntityState(state, key) {
  const v = state?.options?.visibility;
  if (Array.isArray(v?.solo) && v.solo.includes(key)) return "solo";
  if (Array.isArray(v?.hidden) && v.hidden.includes(key)) return "hidden";
  if (state?.options?.groupBy?.grouped?.includes(key)) return "grouped";
  return "normal";
}

export function setEntityState(state, key, next) {
  if (typeof key !== "string" || !key || !ENTITY_STATES.includes(next)) {
    return normalizeViewerState(state);
  }
  const grouped = new Set(state.options.groupBy.grouped);
  const hidden = new Set(state.options.visibility?.hidden ?? []);
  const solo = new Set(state.options.visibility?.solo ?? []);
  if (next === "solo") {
    solo.add(key);
  } else {
    solo.delete(key);
    grouped.delete(key);
    hidden.delete(key);
    if (next === "grouped") grouped.add(key);
    else if (next === "hidden") hidden.add(key);
  }
  return normalizeViewerState({
    ...state,
    options: {
      ...state.options,
      groupBy: { grouped: [...grouped] },
      visibility: { hidden: [...hidden], solo: [...solo] },
    },
  });
}

export function toggleSolo(state, key) {
  if (typeof key !== "string" || !key) return normalizeViewerState(state);
  const solo = new Set(state.options.visibility?.solo ?? []);
  if (solo.has(key)) solo.delete(key);
  else solo.add(key);
  return normalizeViewerState({
    ...state,
    options: {
      ...state.options,
      visibility: { hidden: [...(state.options.visibility?.hidden ?? [])], solo: [...solo] },
    },
  });
}

export function resetVisibility(state) {
  return normalizeViewerState({
    ...state,
    options: {
      ...state.options,
      groupBy: { grouped: [] },
      visibility: { hidden: [], solo: [] },
    },
  });
}

export function soloActive(state) {
  return (state?.options?.visibility?.solo?.length ?? 0) > 0;
}

export function hasAnyVisibilityOverride(state) {
  return (
    (state?.options?.groupBy?.grouped?.length ?? 0) > 0 ||
    (state?.options?.visibility?.hidden?.length ?? 0) > 0 ||
    (state?.options?.visibility?.solo?.length ?? 0) > 0
  );
}
