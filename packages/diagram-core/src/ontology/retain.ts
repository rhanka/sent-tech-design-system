import { boolean, enumeration, text, type AttributeValue } from "../attributes.js";
import { embeddedExecutorBindings } from "../bindings.js";
import { createDocument, type Entity, type Relation } from "../document.js";
import { createProfileRegistry } from "../profile.js";
import { LINEAGE_PROFILE_ID as profile, lineageProfile } from "../profiles/lineage.js";
import { documentRef, entityRef, occurrenceRef, relationRef, viewRef } from "../refs.js";
import { validateDocument, validateView } from "../validate.js";
import { createView, type EntityOccurrence, type RelationOccurrence, type VisualGroup } from "../view.js";
import { explorerLocalId, type ExplorerConversion } from "./convert.js";

export function lineageKey(doc: string, kind: "lane"|"band"|"entity"|"link", id: string) {
  return occurrenceRef(explorerLocalId([doc,"lineage",kind,id]));
}

/** Two independent visual parent chains over the same retained entities.
 * Unit rectangles only witness occurrence identity until Canvas measures them. */
export function retainLineage(source: ExplorerConversion) {
  const doc = source.document;
  if (!doc?.lineage) return;
  const {lanes,bands,links} = doc.lineage;
  const documentId = documentRef(doc.id);
  const entities: Record<string,Entity> = {};
  const relations: Record<string,Relation> = {};
  const relationOccurrences: Record<string,RelationOccurrence> = {};
  const local = (kind: "lane"|"band"|"entity"|"link",id:string) => explorerLocalId([doc.id,"lineage",kind,id]);
  function add(kind:"lane"|"band"|"entity",row:{id:string;label:string}) {
    const key = local(kind,row.id);
    entities[key] = {id:entityRef(key),profile,type:kind === "entity" ? "node" : kind,attributes:{name:text(row.label)}};
  }
  for (const lane of lanes) add("lane",lane);
  for (const band of bands) add("band",band);
  for (const node of doc.entities) add("entity",node);
  function relate(key:string,type:string,a:string,b:string,attributes:Record<string,AttributeValue>) {
    if (!entities[a] || !entities[b]) return;
    const id = relationRef(key);
    const ends = type === "lineage-link" ? ["source","target"] : ["parent","child"];
    const endpoints = [a,b].map((k,i) => ({role:ends[i]!,target:entityRef(k)}));
    relations[id] = {id,profile,type,endpoints,attributes};
    if (type === "lineage-link") {
      const occ = occurrenceRef(key);
      relationOccurrences[occ] = {id:occ,relation:id,
        endpoints:[a,b].map((k,i) => ({role:ends[i]!,occurrence:occurrenceRef(k)}))};
    }
  }
  for (const link of links) {
    const attrs: Record<string,AttributeValue> = {match:enumeration(link.match),toRemove:boolean(link.toRemove)};
    if (link.family) attrs.family = enumeration(link.family);
    for (const key of ["label","fromAttributeId","toAttributeId"] as const)
      if (link[key] !== undefined) attrs[key] = text(link[key]);
    relate(local("link",link.id),"lineage-link",local("entity",link.fromId),local("entity",link.toId),attrs);
  }
  function view(type:"contains"|"refines") {
    const parents = new Map<string,string>();
    const groups: Record<string,VisualGroup> = {};
    const entityOccurrences: Record<string,EntityOccurrence> = {};
    function bind(child:string,parent:string) {
      if (!entities[parent]) return;
      parents.set(child,parent);
      groups[parent] = {id:parent,occurrence:occurrenceRef(parent)};
      relate(type+"-"+child,type,parent,child,{});
    }
    if (type === "contains") for (const band of bands)
      bind(local("band",band.id),band.parentBandId ? local("band",band.parentBandId) : local("lane",band.laneId));
    for (const {entity,laneId} of source.inspector) {
      const key = local("entity",entity.id);
      if (type === "contains" && laneId) bind(key,entity.bandId ? local("band",entity.bandId) : local("lane",laneId));
      if (type === "refines" && entity.parentId) bind(key,local("entity",entity.parentId));
    }
    Object.entries(entities).forEach(([key,entity],z) => {
      const id = occurrenceRef(key), group = parents.get(key);
      entityOccurrences[id] = {id,entity:entity.id,z,geometry:{x:0,y:0,width:1,height:1},...(group ? {group} : {})};
    });
    return {...createView({viewId:viewRef(type),semanticDocumentId:documentId}),groups,entityOccurrences,relationOccurrences};
  }
  const membership = view("contains"), refinement = view("refines");
  const semantic = {...createDocument({documentId,profileRefs:[profile]}),
    entities:Object.fromEntries(Object.values(entities).map(e => [e.id,e])),relations};
  const options = {registry:createProfileRegistry([lineageProfile]),bindings:embeddedExecutorBindings([lineageProfile])};
  const diagnostics = [...validateDocument(semantic,options),...validateView(membership,semantic,options),
    ...validateView(refinement,semantic,options)];
  return {semantic,membership,refinement,diagnostics,pin:options.bindings.rows[0]!.profilePin};
}
