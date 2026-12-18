export * from "../../src/scene";
import * as scene from "../../src/scene";
const TYPE_SHAPE = {
  Character: "diamond",
  Alias: "diamond",
  DisguisePersona: "star",
  NarrativeRole: "star",
  Location: "triangle",
  Organization: "hexagon",
  Evidence: "square",
  Object: "square",
  ForensicMethod: "hexagon",
  Work: "hexagon",
  ChapterOrStory: "dot",
  Saga: "hexagon",
  Author: "star",
  Translator: "triangle",
  OntologyClass: "roundedbox",
  OntologyCommunity: "roundedbox",
  OntologyTypeGroup: "roundedbox",
};
const REL_DASH = {
  appears_in: "solid",
  part_of: "solid",
  belongs_to_saga: "solid",
  contains_evidence: "solid",
  written_by: "solid",
  narrates: "solid",
  alias_of: "solid",
  same_as: "solid",
  commits: "dashed",
  investigates: "dashed",
  assists: "dashed",
  opposes: "dashed",
  targets: "dashed",
  suspected_of: "dashed",
  disguises_as: "dashed",
  motivates: "dashed",
  occurs_at: "dotted",
  located_in: "dotted",
  establishes_fact: "dotted",
  mentions: "dotted",
  used_in: "long-dash",
  uses_method: "long-dash",
  involves: "long-dash",
  subclass_of: "solid",
  has_instance: "dotted",
  has_member: "dotted",
};
const TYPE_VARIANT = {
  Alias: { fill: "hollow" },
  DisguisePersona: { fill: "hollow" },
  Author: { border: "bold" },
  Translator: { fill: "hollow" },
  ForensicMethod: { fill: "hollow" },
  Saga: { border: "bold" },
  Object: { fill: "hollow" },
  Work: { fill: "hollow", border: "bold" },
  ChapterOrStory: { border: "bold" },
};
export const GROUP_PALETTE = [
  "#4f7cac",
  "#f59e0b",
  "#10b981",
  "#ef4444",
  "#8b5cf6",
  "#14b8a6",
  "#f97316",
  "#64748b",
  "#ec4899",
  "#22c55e",
  "#3b82f6",
  "#a855f7",
];
const profile = { shapes: TYPE_SHAPE, variants: TYPE_VARIANT, dashes: REL_DASH, hubTypes: ["Character"] };
const low = [226, 232, 240], high = [239, 68, 68];
export const focusColor = scene.cssColorToRgba("oklch(50% 0.134 242.749)");
const options = { profile, palette: GROUP_PALETTE, edgeColor: [148,163,184], focusColor, low, high };
export const buildGraphRendererPayload = (s, o = {}) => scene.buildGraphRendererPayload(s, { ...options, ...o });
export const buildScene = (g, o = {}) => scene.buildScene(g, { ...options, ...o });
export const buildWindowScene = (g, o = {}) => scene.buildWindowScene(g, { ...options, ...o });
export const computeGodClass = (n, d, m) => scene.computeGodClass(n, d, m, profile.hubTypes);
export const applyWeakFilter = (s, w) => scene.applyWeakFilter(s, w, options);
export const shapeForType = n => scene.shapeForType(n, profile);
export const variantForType = n => scene.variantForType(n, profile);
export const dashForRelation = r => scene.dashForRelation(r, profile);
export const communityStats = g => scene.communityStats(g, GROUP_PALETTE);
export const colorForGroup = k => scene.colorForGroup(k, GROUP_PALETTE);
export const colorForChurn = k => scene.colorForChurn(k, low, high);
export const buildOntologyTree = (t,c,f) => scene.buildOntologyTree(t,c,f,["Process","Tool","Data","Org"]);
