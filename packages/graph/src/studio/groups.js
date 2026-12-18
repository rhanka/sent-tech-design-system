// MIT · Studio port faea9376c
import { uniqueStrings, GROUP_KIND, groupKeyForCommunity, groupKeyForOntology, groupKeyForType, groupKeyForHierarchy, ONTOLOGY_LEVELS } from "../scene/keys.js";
import { normalizeViewerState } from "./state.js";
import { toggleIn } from "./select.js";

function withGrouped(state, nextKeys) {
  return normalizeViewerState({
    ...state,
    options: {
      ...state.options,
      groupBy: { grouped: uniqueStrings(nextKeys) },
    },
  });
}

export function toggleGroupItem(state, key) {
  if (typeof key !== "string" || !key) return normalizeViewerState(state);
  return withGrouped(state, toggleIn(state.options.groupBy.grouped, key));
}

export function toggleGroupOntology(state, classId) {
  if (typeof classId !== "string" || !classId) return normalizeViewerState(state);
  return toggleGroupItem(state, groupKeyForOntology(classId));
}

export function toggleGroupCommunity(state, communityKey) {
  if (typeof communityKey !== "string" || !communityKey) return normalizeViewerState(state);
  return toggleGroupItem(state, groupKeyForCommunity(communityKey));
}

export function toggleGroupType(state, typeName) {
  if (typeof typeName !== "string" || !typeName) return normalizeViewerState(state);
  return toggleGroupItem(state, groupKeyForType(typeName));
}

export function toggleGroupHierarchy(state, forestKey, nodeId) {
  if (typeof forestKey !== "string" || !forestKey) return normalizeViewerState(state);
  if (typeof nodeId !== "string" || !nodeId) return normalizeViewerState(state);
  return toggleGroupItem(state, groupKeyForHierarchy(forestKey, nodeId));
}

export function isOntologyGrouped(state, classId) {
  return state?.options?.groupBy?.grouped?.includes(groupKeyForOntology(classId)) ?? false;
}

export function isCommunityGrouped(state, communityKey) {
  return state?.options?.groupBy?.grouped?.includes(groupKeyForCommunity(communityKey)) ?? false;
}

export function isTypeGrouped(state, typeName) {
  return state?.options?.groupBy?.grouped?.includes(groupKeyForType(typeName)) ?? false;
}

export function clearGrouping(state) {
  return withGrouped(state, []);
}

function keysExceptKind(state, kind) {
  return (state.options.groupBy.grouped ?? []).filter(
    (k) => typeof k === "string" && !k.startsWith(`${kind}:`),
  );
}

export function clearOntologyGrouping(state) {
  const kept = (state.options.groupBy.grouped ?? []).filter(
    (k) =>
      typeof k === "string" &&
      !k.startsWith(`${GROUP_KIND.ontology}:`) &&
      !k.startsWith(`${GROUP_KIND.type}:`) &&
      !k.startsWith(`${GROUP_KIND.hierarchy}:`),
  );
  return withGrouped(state, kept);
}

export function clearCommunityGrouping(state) {
  return withGrouped(state, keysExceptKind(state, GROUP_KIND.community));
}

export function hasOntologyGrouping(state) {
  return (state?.options?.groupBy?.grouped ?? []).some(
    (k) =>
      typeof k === "string" &&
      (k.startsWith(`${GROUP_KIND.ontology}:`) ||
        k.startsWith(`${GROUP_KIND.type}:`) ||
        k.startsWith(`${GROUP_KIND.hierarchy}:`)),
  );
}

export function hasCommunityGrouping(state) {
  return (state?.options?.groupBy?.grouped ?? []).some(
    (k) => typeof k === "string" && k.startsWith(`${GROUP_KIND.community}:`),
  );
}

export function groupOntologyLevel(state, level, levelClassIds = [], levelTypeNames = []) {
  const kept = (state.options.groupBy.grouped ?? []).filter(
    (k) =>
      typeof k === "string" &&
      !k.startsWith(`${GROUP_KIND.ontology}:`) &&
      !k.startsWith(`${GROUP_KIND.type}:`),
  );
  const next =
    level === ONTOLOGY_LEVELS.type
      ? uniqueStrings(levelTypeNames).map(groupKeyForType)
      : uniqueStrings(levelClassIds).map(groupKeyForOntology);
  return withGrouped(state, [...kept, ...next]);
}

export function groupAllCommunities(state, communityKeys = []) {
  const kept = keysExceptKind(state, GROUP_KIND.community);
  return withGrouped(state, [...kept, ...uniqueStrings(communityKeys).map(groupKeyForCommunity)]);
}

export function foldOntologyToLevel(state, levelClassIds = []) {
  const ids = uniqueStrings(levelClassIds);
  const kept = (state.options.groupBy.grouped ?? []).filter(
    (k) => typeof k === "string" && !k.startsWith(`${GROUP_KIND.ontology}:`),
  );
  return withGrouped(state, [...kept, ...ids.map(groupKeyForOntology)]);
}
