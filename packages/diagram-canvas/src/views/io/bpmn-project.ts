import { languageOf } from "../../presentation/diagramSceneLabels.js";
import {
  BPMN3_PROFILE_ID, bpmn3Profile, createDocument, createState, createView, documentRef, entityRef, hashContent,
  isExportableLocalId, occurrenceRef, relationRef, serialiseState, viewRef,
  type AttributeSchema, type AttributeValue, type Entity, type Relation, type RelationEndpoint,
  type ScalarAttributeValue, type ScalarSchema, type EntityOccurrence, type RelationOccurrence,
} from "@sentropic/diagram-core";
import { BPMN_SOURCE_NAMESPACE, bpmnAttachment, detachBpmnSource, type BpmnProject, type BpmnSavedView } from "../project.js";
import { isBpmnModelElement, isBpmnModelNamespace, type BpmnElement } from "./bpmn-coverage.js";
import { bpmnDrawingReader, readBpmn, type BpmnFile } from "./bpmn.js";

const entities = new Map(bpmn3Profile.entityTypes.map(type => [type.id, type]));
const relations = new Map(bpmn3Profile.relationTypes.map(type => [type.id, type]));
const names = new Map([...entities.keys(), ...relations.keys()].map(type => [type[0]!.toLowerCase() + type.slice(1), type]));
const composedTypes = new Map(Object.entries({
  ioSpecification: "InputOutputSpecification",
  childLaneSet: "LaneSet",
  conditionExpression: "FormalExpression",
  timeDate: "FormalExpression",
  timeCycle: "FormalExpression",
  timeDuration: "FormalExpression",
  completionCondition: "FormalExpression",
  loopCondition: "FormalExpression",
  loopCardinality: "FormalExpression",
  transformation: "FormalExpression",
  from: "FormalExpression",
  to: "FormalExpression",
}));

const families = new Map<string, ReadonlySet<string>>();
const effectiveFields = new Map<string, readonly AttributeSchema[]>();
function ancestry(type: string): ReadonlySet<string> {
  const cached = families.get(type);
  if (cached) return cached;
  const lineage = new Set([type, ...(entities.get(type)?.supertypes ?? []).flatMap(parent => [...ancestry(parent)])]);
  families.set(type, lineage);
  return lineage;
}
function fields(type: string): readonly AttributeSchema[] {
  const cached = effectiveFields.get(type);
  if (cached) return cached;
  const declaration = entities.get(type);
  const inherited = (declaration?.supertypes ?? []).flatMap(parent => fields(parent));
  const declared = declaration?.attributes ?? relations.get(type)?.attributes ?? [];
  const combined = [...new Map([...inherited, ...declared].map(field => [field.name, field])).values()];
  effectiveFields.set(type, combined);
  return combined;
}
const belongsTo = (type: string, allowed: readonly string[] = []) =>
  allowed.length === 0 || allowed.some(family => ancestry(type).has(family));

const localName = (name: string) => name.slice(name.lastIndexOf(":") + 1);
const directText = (element: BpmnElement) => element.content.filter(part => typeof part === "string").join("");
const children = (element: BpmnElement) => element.content.filter(part => typeof part === "number");

interface Item {
  readonly key: string;
  readonly index: number;
  readonly type: string;
  readonly xml: BpmnElement;
  readonly id: Entity["id"] | Relation["id"];
}

function semanticModel(file: BpmnFile, elementIdentity: (index: number) => number) {
  const opaque = new Set(file.diagnostics.filter(note => note.code === "extension").map(note => note.element));
  const items = new Map<number, Item>();
  const byKey = new Map<string, Item>();
  const usedIds = new Set(file.elements.map(element => element.attributes.id));
  const targetNamespace = file.elements[0]?.attributes.targetNamespace;
  let sequence = 0;
  const unique = (index: number) => {
    let key: string;
    do { key = `_bpmn_${elementIdentity(index)}_${sequence++}`; } while (usedIds.has(key));
    usedIds.add(key);
    return key;
  };
  const anonymousKey = (position: number) => {
    let key = "_anon_" + position;
    while (usedIds.has(key)) key += "_";
    return key;
  };

  function namespace(element: BpmnElement, prefix: string): string | undefined {
    const key = prefix ? "xmlns:" + prefix : "xmlns";
    for (let at: BpmnElement | undefined = element; at;
      at = at.parent === undefined ? undefined : file.elements[at.parent]) {
      if (Object.hasOwn(at.attributes, key)) return at.attributes[key];
    }
    return undefined;
  }

  function kind(element: BpmnElement): string | undefined {
    const name = localName(element.name);
    const direct = names.get(name) ?? composedTypes.get(name);
    const parent = element.parent === undefined ? undefined : items.get(element.parent);
    const slot = parent && fields(parent.type).find(field => field.name === name);
    const scalar = slot?.kind === "collection" ? slot.item : slot;
    const expected = scalar?.kind === "reference" && scalar.refKind === "entity" && scalar.targetTypes?.length === 1
      ? scalar.targetTypes[0] : undefined;
    const explicit = Object.entries(element.attributes).find(([key]) => {
      if (localName(key) !== "type" || !key.includes(":")) return false;
      return namespace(element, key.split(":")[0]!) === "http://www.w3.org/2001/XMLSchema-instance";
    });
    const qualified = explicit?.[1];
    const prefix = qualified?.includes(":") ? qualified.split(":")[0] : undefined;
    const requested = qualified && isBpmnModelNamespace(namespace(element, prefix ?? ""))
      ? localName(qualified).replace(/^t(?=[A-Z])/u, "") : undefined;
    if (requested && entities.has(requested) && belongsTo(requested, expected ? [expected] : direct ? [direct] : [])) {
      return requested;
    }
    return direct;
  }

  // Reference-only children such as <sourceRef> contain text and have no
  // semantic identity. Composition children can be anonymous.
  for (const [index, element] of file.elements.entries()) {
    if (!isBpmnModelElement(element) || opaque.has(index)) continue;
    const type = kind(element);
    if (!type || entities.get(type)?.abstract || (!entities.has(type) && !relations.has(type))) continue;
    const authored = element.attributes.id;
    const key = authored || anonymousKey(index);
    const preferred = authored || anonymousKey(elementIdentity(index));
    const id = isExportableLocalId(preferred) && !byKey.has(key) ? preferred : unique(index);
    const item = { key, index, type, xml: element, id: relations.has(type) ? relationRef(id) : entityRef(id) };
    items.set(index, item);
    if (!byKey.has(key)) byKey.set(key, item);
  }

  function resolve(value: string | Item, owner: BpmnElement | undefined): Item | undefined {
    if (typeof value !== "string") return value;
    const key = value.trim();
    const separator = key.indexOf(":");
    if (separator < 0) return byKey.get(key);
    if (owner && targetNamespace && namespace(owner, key.slice(0, separator)) === targetNamespace) {
      return byKey.get(key.slice(separator + 1));
    }
    return undefined;
  }
  const refs = (item: Item, name: string, composition = false): (string | Item)[] => {
    const attribute = item.xml.attributes[name];
    if (attribute !== undefined) return attribute.trim().split(/\s+/u).filter(Boolean);
    return children(item.xml).flatMap(index => {
      const child = file.elements[index]!;
      if (opaque.has(index) || localName(child.name) !== name) return [];
      const composed = composition && items.get(index);
      return [composed || resolve(directText(child), child) || ""];
    });
  };

  function endpoint(declaration: NonNullable<ReturnType<typeof relations.get>>, role: string, value: string | Item, owner: Item | undefined): RelationEndpoint | undefined {
    const target = resolve(value, owner?.xml), slot = declaration.roles.find(candidate => candidate.role === role);
    if (!target || !slot) return undefined;
    const isRelation = relations.has(target.type);
    if (isRelation ? !slot.targets.includes("relation") || !slot.relationTypes?.includes(target.type) :
      !slot.targets.includes("entity") || !belongsTo(target.type, slot.entityTypes)) return undefined;
    return { role, target: target.id };
  }

  const pending = new Map<string, { type: string; id: Relation["id"]; endpoints: readonly RelationEndpoint[]; item?: Item }>();
  const invalid = new Set<string>();
  function link(type: string, id: Relation["id"], ends: readonly (readonly [string, string | Item])[], item?: Item) {
    const declaration = relations.get(type)!;
    const owner = item ?? ends.find(([, value]) => typeof value !== "string")?.[1];
    const endpoints = ends.flatMap(([role, value]) => endpoint(declaration, role, value, typeof owner === "string" ? undefined : owner) ?? []);
    if (endpoints.length !== ends.length || declaration.roles.some(role => {
      const count = endpoints.filter(end => end.role === role.role).length;
      return count < role.cardinality.min || count > role.cardinality.max;
    })) {
      invalid.add(id);
      return;
    }
    pending.set(id, { id, type, endpoints, ...(item && { item }) });
  }
  const pair = (role: string, item: Item, otherRole: string, target: Item | string) =>
    [[role, item], [otherRole, target]] as const;

  for (const item of items.values()) {
    const owner = item.xml.parent === undefined ? undefined : items.get(item.xml.parent);
    if (relations.has(item.type)) {
      const data = item.type === "DataInputAssociation" || item.type === "DataOutputAssociation";
      link(item.type, item.id as Relation["id"], [
        ...(data && owner ? [["owner", owner] as const] : []),
        ...refs(item, "sourceRef").map(value => ["source", value] as const),
        ...refs(item, "targetRef").map(value => ["target", value] as const),
      ], item);
    }
    if (owner && (belongsTo(item.type, ["FlowElement", "Artifact"]) || item.type === "SequenceFlow" || item.type === "Association")) {
      const type = belongsTo(owner.type, ["FlowElementsContainer"]) ? "Content" :
        belongsTo(owner.type, ["Collaboration"]) ? "ArtifactContent" : undefined;
      if (type) link(type, relationRef(unique(item.index)), pair("parent", owner, "child", item));
    }
    if (item.type === "Lane") {
      for (const member of refs(item, "flowNodeRef")) link("LaneMember", relationRef(unique(item.index)), pair("lane", item, "member", member));
    }
    const boundary = refs(item, "attachedToRef")[0];
    if (item.type === "BoundaryEvent" && boundary) link("BorderAttachment", relationRef(unique(item.index)), pair("event", item, "activity", boundary));
    const defaultFlow = refs(item, "default")[0];
    if (defaultFlow) link("DefaultFlow", relationRef(unique(item.index)), pair("owner", item, "flow", defaultFlow));
  }

  // Remove dependent ownership/connectors when their target could not be
  // represented. The original element and any drawing are still retained.
  const contentParents = new Map<string, string>();
  for (const relation of pending.values()) {
    if (relation.type !== "Content") continue;
    const parent = relation.endpoints.find(end => end.role === "parent")?.target;
    const child = relation.endpoints.find(end => end.role === "child")?.target;
    if (parent && child) contentParents.set(child, parent);
  }
  const dependents = new Map<string, Relation["id"][]>();
  for (const relation of pending.values()) {
    if (relation.type === "SequenceFlow") {
      const source = relation.endpoints.find(end => end.role === "source")?.target;
      const target = relation.endpoints.find(end => end.role === "target")?.target;
      const fromParent = source && contentParents.get(source);
      const toParent = target && contentParents.get(target);
      if (fromParent && toParent && fromParent !== toParent) invalid.add(relation.id);
    } else if (relation.type === "DefaultFlow") {
      const owner = relation.endpoints.find(end => end.role === "owner")?.target;
      const flowId = relation.endpoints.find(end => end.role === "flow")?.target;
      const flow = flowId ? pending.get(flowId) : undefined;
      if (flow && flow.endpoints.find(end => end.role === "source")?.target !== owner) invalid.add(relation.id);
    }
    for (const end of relation.endpoints) {
      if (!end.target.startsWith("relation:")) continue;
      const uses = dependents.get(end.target) ?? [];
      uses.push(relation.id);
      dependents.set(end.target, uses);
      if (!pending.has(end.target)) invalid.add(end.target);
    }
  }
  for (const missing of invalid) {
    pending.delete(missing);
    for (const dependent of dependents.get(missing) ?? []) invalid.add(dependent);
  }

  function scalar(slot: ScalarSchema, raw: string | Item, item: Item): ScalarAttributeValue | undefined {
    if (slot.kind === "reference") {
      const target = resolve(raw, item.xml);
      if (!target) return undefined;
      const relation = relations.has(target.type);
      const valid = relation ? pending.has(target.id) &&
        (slot.refKind === "relation" && (!slot.targetTypes?.length || slot.targetTypes.includes(target.type)) ||
         slot.refKind === "entity-or-relation" && slot.relationTargetTypes.includes(target.type)) :
        (slot.refKind === "entity" || slot.refKind === "entity-or-relation") && belongsTo(target.type, slot.targetTypes);
      return valid ? { kind: "reference", value: target.id } : undefined;
    }
    if (typeof raw !== "string") return undefined;
    if (slot.kind === "text") return { kind: "text", value: raw };
    if (slot.kind === "boolean" && /^(true|false|0|1)$/u.test(raw.trim())) return { kind: "boolean", value: /^(true|1)$/u.test(raw.trim()) };
    if (slot.kind === "enum" && slot.values.includes(raw)) return { kind: "enum", value: raw };
    if (slot.kind === "quantity" && raw.trim() && Number.isFinite(Number(raw)) && slot.units[0])
      return { kind: "quantity", value: Number(raw), unit: slot.units[0] };
    return undefined;
  }

  function attributes(item: Item): Readonly<Record<string, AttributeValue>> {
    const values: Record<string, AttributeValue> = {};
    for (const field of fields(item.type)) {
      if (field.kind === "struct") continue;
      const slot = field.kind === "collection" ? field.item : field;
      const matches = children(item.xml).filter(index => !opaque.has(index) && localName(file.elements[index]!.name) === field.name);
      const raw = slot.kind === "reference" ? refs(item, field.name, true) :
        Object.hasOwn(item.xml.attributes, field.name) ? [item.xml.attributes[field.name]!] :
        matches.length > 0 ? matches.map(index => directText(file.elements[index]!)) :
        field.name === "body" && ancestry(item.type).has("Expression") ? [directText(item.xml)] : [];
      const parsed = raw.flatMap(value => scalar(slot, value, item) ?? []);
      if (parsed.length === 0) continue;
      if (field.kind === "collection") {
        if (parsed.length <= field.maxItems) values[field.name] = { kind: "collection", items: parsed };
      } else {
        values[field.name] = parsed[0]!;
      }
    }
    return values;
  }

  const documentEntities: Record<string, Entity> = {}, documentRelations: Record<string, Relation> = {};
  for (const item of items.values()) {
    if (entities.has(item.type)) documentEntities[item.id] = {
      id: item.id as Entity["id"], profile: BPMN3_PROFILE_ID, type: item.type, attributes: attributes(item),
    };
  }
  for (const { id, type, endpoints, item } of pending.values()) documentRelations[id] = {
    id, profile: BPMN3_PROFILE_ID, type, endpoints, attributes: item ? attributes(item) : {},
  };
  return { entities: documentEntities, relations: documentRelations, byKey, items };
}

export function createBpmnProject(file: BpmnFile): BpmnProject {
  return projectBpmn(file, {
    namespace: BPMN_SOURCE_NAMESPACE, schemaVersion: "1", scope: { kind: "document" },
    validation: "preserved-unvalidated", contentHash: hashContent(file.xml), source: file.xml,
  });
}

/** A writer's comparison model keeps the verified attachment and document
 * identity of the original, even when the staged XML has changed. */
export function projectBpmn(
  file: BpmnFile,
  attachment: NonNullable<ReturnType<typeof bpmnAttachment>>,
  sourceElements?: Map<string, BpmnElement>,
  elementIdentity: (index: number) => number = index => index,
  placementIdentity = (index: number) => occurrenceRef("di-" + elementIdentity(index)),
): BpmnProject {
  const semantic = semanticModel(file, elementIdentity);
  if (sourceElements) {
    for (const item of semantic.items.values()) sourceElements.set(item.id, item.xml);
  }
  const document = {
    ...createDocument({ documentId: documentRef("bpmn-" + attachment.contentHash.split(":")[1]), profileRefs: [BPMN3_PROFILE_ID] }),
    entities: semantic.entities, relations: semantic.relations,
    extensions: [attachment],
  };
  const bpmnViews: Record<string, BpmnSavedView> = {};
  const drawingAt = bpmnDrawingReader(file);
  const views = file.diagrams.map((diagram, index) => {
    const view = createView({ viewId: viewRef("diagram-" + String(index + 1).padStart(5, "0")), semanticDocumentId: document.documentId });
    const drawing = drawingAt(index);
    const entityOccurrences: Record<string, EntityOccurrence> = {};
    const relationOccurrences: Record<string, RelationOccurrence> = {};
    const placementIds = new Map<string, EntityOccurrence["id"]>();
    const byTarget = new Map<string, EntityOccurrence["id"]>();
    const bare: BpmnSavedView["bare"][number][] = [];
    const edges: ({ id: RelationOccurrence["id"]; relation: Relation } &
      Pick<RelationOccurrence, "labelBounds" | "waypoints">)[] = [];
    for (const occurrence of diagram.occurrences) {
      const { key, semantic: original, bounds, label, waypoints, expanded, orientation } = occurrence;
      const item = original && semantic.byKey.get(original);
      const id = placementIdentity(occurrence.element);
      const entity = item && document.entities[item.id], relation = item && document.relations[item.id];
      const fromDi = {
        ...(label && { labelBounds: label }), ...(expanded !== undefined && { expanded }), ...(orientation && { orientation }),
      };
      if (entity && bounds) {
        entityOccurrences[id] = { id, entity: entity.id, geometry: bounds, ...fromDi };
        if (!byTarget.has(entity.id)) byTarget.set(entity.id, id);
      } else if (relation && !bounds) {
        edges.push({ id, relation, ...(label && { labelBounds: label }), ...(waypoints.length && { waypoints }) });
        if (!byTarget.has(relation.id)) byTarget.set(relation.id, id);
      }
      if ((entity && bounds) || (relation && !bounds)) placementIds.set(key, id);
      else bare.push({
        key, ...(bounds && { bounds }), ...(label && { label }), ...(waypoints.length && { waypoints }),
        ...(orientation && { orientation }), ...(expanded !== undefined && { expanded }),
      });
    }
    for (const { id, relation, ...geometry } of edges) {
      relationOccurrences[id] = {
        id, relation: relation.id, ...geometry,
        endpoints: relation.endpoints.flatMap(end => {
          const occurrence = byTarget.get(end.target);
          return occurrence ? [{ role: end.role, occurrence }] : [];
        }),
      };
    }
    bpmnViews[view.viewId] = {
      name: diagram.name, graph: drawing.graph, closed: drawing.closed,
      drawingLinks: drawing.positions.drawingLinks, placements: [...placementIds], bare,
    };
    return { ...view, entityOccurrences, relationOccurrences };
  });
  return { ...createState(document, views), bpmnViews };
}

export interface BpmnSourceOptions {
  readonly source?: string | undefined;
  readonly locale?: string;
}

export function checkedBpmnSource(project: BpmnProject, options: BpmnSourceOptions): string {
  const attachment = bpmnAttachment(project);
  const source = options.source ?? attachment?.source;
  const fr = languageOf(options.locale) === "fr";
  if (!attachment || source === undefined) throw new Error(fr
    ? "Le fichier BPMN original est manquant."
    : "The original BPMN attachment is missing.");
  if (hashContent(source) !== attachment.contentHash) throw new Error(fr
    ? "La somme de contrôle du fichier BPMN original ne correspond pas."
    : "The original BPMN attachment checksum does not match.");
  return source;
}

/** Return the untouched source, checking embedded and host-provided payloads alike. */
export function saveBpmnSource(project: BpmnProject, options: BpmnSourceOptions = {}): string {
  const source = checkedBpmnSource(project, options);
  const detached = detachBpmnSource(project).project;
  const fr = languageOf(options.locale) === "fr";
  if (serialiseState(detached) !== serialiseState(detachBpmnSource(createBpmnProject(readBpmn(source))).project)) throw new Error(fr
    ? "L’export BPMN prend en charge les projets intacts."
    : "BPMN export supports untouched projects.");
  return source;
}
