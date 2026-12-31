import { BPMN3_PROFILE_ID, bpmn3Profile, type EntityRef } from "@sentropic/diagram-core";
import type { EditorPack } from "../../core/contracts.js";
import { reason, refuse } from "../../messages.js";

const entities = new Map(bpmn3Profile.entityTypes.map(type => [type.id, type]));
const relations = new Map(bpmn3Profile.relationTypes.map(type => [type.id, type]));
const ancestry = (type: string): string[] => [type, ...(entities.get(type)?.supertypes ?? []).flatMap(ancestry)];

export const bpmnGestures: EditorPack = {
  profile: BPMN3_PROFILE_ID,
  version: "1",
  palette: [],
  fields({ kind, type }) {
    if (kind === "entity" && type === "TextAnnotation") return [{ name: "text", label: "Name", kind: "text" }];
    const schemas = kind === "entity" ? ancestry(type).flatMap(t => entities.get(t)?.attributes ?? []) : relations.get(type)?.attributes;
    return schemas?.some(field => field.name === "name" && field.kind === "text")
      ? [{ name: "name", label: "Name", kind: "text" }] : [];
  },
  measure() { return refuse("unsupported"); },
  legalEnds({ context, role, relationType, selectedEnds }) {
    const view = context.views[context.activeViewId]!;
    const relation = relationType && relations.get(relationType);
    const rule = relation && relation.roles.find(candidate => candidate.role === role);
    if (!rule || !["SequenceFlow", "MessageFlow", "Association", "ConversationLink"].includes(relationType!)) return [];
    const other = selectedEnds[0];
    if (!other) return [];
    const parents = new Map<EntityRef, string>();
    for (const relation of Object.values(context.document.relations)) {
      if (relation.type !== "Content") continue;
      const child = relation.endpoints.find(end => end.role === "child")?.target;
      const parent = relation.endpoints.find(end => end.role === "parent")?.target;
      if (child && parent && context.document.entities[child]) parents.set(child as EntityRef, parent);
    }
    return Object.values(view.entityOccurrences).map(occurrence => {
      const target = occurrence.entity;
      const type = context.document.entities[target]!.type;
      const families = ancestry(type);
      let why: string | undefined;
      if (other.target === target) why = "duplicate-end";
      else if (rule.entityTypes?.length && !rule.entityTypes.some(type => families.includes(type))) why = "unsupported-target";
      else if (relationType === "SequenceFlow") {
        if (parents.get(target) !== parents.get(other.target as EntityRef)) why = "bpmn-link-scope";
        else if (role === "source" && families.includes("EndEvent") ||
          role === "target" && (families.includes("StartEvent") || families.includes("BoundaryEvent"))) why = "bpmn-link-direction";
      }
      return { occurrence: occurrence.id, target, role, legal: !why, reasons: why ? [reason("en", why)] : [] };
    });
  },
  relationKinds: () => [],
  retypes: () => [],
  validate: () => [],
  projectScene() { return refuse("unsupported"); },
};

export function bpmnNameField(type: string) { return type === "TextAnnotation" ? "text" : "name"; }
