// MIT · Studio port faea9376c
import { displayValue, nodeType } from "./fields.js";

const TYPE_SHAPE = { OntologyClass: "roundedbox", OntologyCommunity: "roundedbox", OntologyTypeGroup: "roundedbox" };
const REL_DASH = { has_instance: "dotted", has_member: "dotted" };
export function dashForRelation(relation, profile = {}) {
  if (!relation) return undefined;
  if (Object.hasOwn(profile.dashes ?? {}, relation)) return profile.dashes[relation];
  return Object.hasOwn(REL_DASH, relation) ? REL_DASH[relation] : "solid";
}
const FALLBACK_TYPE_SHAPES = ["dot", "triangle", "square", "diamond", "hexagon", "star"];
function stableTypeHash(value) {
  const text = String(value ?? "");
  let hash = 2166136261;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

export function fallbackShapeForType(type) {
  const t = displayValue(type);
  if (!t) return "dot";
  return FALLBACK_TYPE_SHAPES[stableTypeHash(t) % FALLBACK_TYPE_SHAPES.length];
}

export function shapeForType(node, profile = {}) {
  const t = nodeType(node);
  if (!t) return "dot";
  return (Object.hasOwn(profile.shapes ?? {}, t) ? profile.shapes[t] : undefined) ?? (Object.hasOwn(TYPE_SHAPE, t) ? TYPE_SHAPE[t] : undefined) ?? fallbackShapeForType(t);
}

export function variantForType(node, profile = {}) {
  const t = nodeType(node);
  return (t && profile.variants?.[t]) || {};
}
