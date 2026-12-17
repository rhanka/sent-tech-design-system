import { canonicalBytes } from "../sha256.js";
import { pointer, reporter, type ExplorerDiagnostic, type Report } from "./diagnostics.js";
import { readDocument, utf8Size, type ExplorerReadOptions } from "./shape.js";
import type {
  NormalizedExplorerAttribute as Attribute, NormalizedExplorerDocument as Document,
  NormalizedExplorerEntity as Entity, NormalizedExplorerErd as Erd,
} from "./types.generated.js";

type Kind = "entity" | "attribute" | "lane" | "band" | "link" | "frame" | "relationship";
export type ExplorerIdentity = readonly [document: string, view: string, kind: Kind, id: string, owner?: string];
export const explorerLocalId = (identity: ExplorerIdentity) =>
  identity[2] + "-" + identity.map(part => part!.length + "-" + part).join("");

export interface ExplorerConversion {
  document?: Document;
  documentSha256?: string;
  /** IDs reused by entity or link rows, including rows omitted in recovery. */
  ambiguousGapRefs?: string[];
  diagnostics: ExplorerDiagnostic[];
  /** Retained row pointers to original source pointers, including nested fields. */
  sourcePaths: Record<string,string>;
  inspector: Array<{ entity: Entity; ref: string; laneId?: string }>;
}

type Row = { id: string };
type Path = (row: object) => string;
function unique<T extends Row>(rows: T[], path: Path, report: Report, index = new Map<string,T>()) {
  let count = 0;
  for (const row of rows) {
    if (index.has(row.id)) {
      report("duplicate-id",path(row),"Row omitted. Supply a unique identifier and required label.");
      continue;
    }
    index.set(row.id,row);
    rows[count++] = row;
  }
  rows.length = count;
  return index;
}

function hierarchy<T extends Row>(rows: Map<string,T>, key: keyof T & string, path: Path, report: Report) {
  const invalid = new Set<string>();
  const done = new Set<string>();
  for (const start of rows.values()) {
    const chain = new Set<string>();
    let current: T | undefined = start;
    while (current && !done.has(current.id)) {
      chain.add(current.id);
      const parent = current[key] as string | undefined;
      if (parent === undefined) break;
      if (chain.has(parent) || !rows.has(parent)) {
        report(chain.has(parent) ? "hierarchy-cycle" : "contract-dangling-ref",path(current)+"/"+key,
          "Check the parent reference and remove any cycle.");
        for (const id of chain) invalid.add(id);
        delete current[key];
        break;
      }
      current = rows.get(parent);
    }
    if (current && invalid.has(current.id)) for (const id of chain) invalid.add(id);
    for (const id of chain) done.add(id);
  }
  return invalid;
}

function checkSources(row: Pick<Entity,"provenance"|"slideRefs"|"workbookRefs">, path: Path, report: Report) {
  for (const ref of [...row.provenance ?? [], ...row.slideRefs ?? [], ...row.workbookRefs ?? []]) {
    if (ref.href === undefined) continue;
    if (/^[^\s\\\p{Cc}]+$/u.test(ref.href) && /^(?:#[^#]+|https?:\/\/[^/@?#]+(?:[/?#].*)?)$/.test(ref.href)) continue;
    report("link-blocked",path(ref)+"/href","Link blocked. Supply a valid source address.");
    delete ref.href;
  }
}

type Fields = Map<string,Map<string,Attribute>>;
function checkView(view: Erd["views"][number], owners: Fields, path: Path, report: Report) {
  const members = new Set<string>();
  function refs(ids: string[], here: string, allowed: (id:string) => boolean) {
    const seen = new Set<string>();
    return ids.filter((id,i) => {
      if (seen.has(id) || !allowed(id)) {
        report(seen.has(id) ? "duplicate-id" : "contract-dangling-ref",here+"/"+i,"Supply one reference to a member of this view.");
        return false;
      }
      seen.add(id);
      return true;
    });
  }
  view.entityIds = refs(view.entityIds,path(view)+"/entityIds",id => owners.has(id));
  for (const id of view.entityIds) members.add(id);
  const frames = unique(view.frames ?? [],path,report);
  hierarchy(frames,"parentFrameId",path,report);
  const assigned = new Set<string>();
  for (const frame of frames.values()) {
    if (!frame.entityIds) continue;
    frame.entityIds = refs(frame.entityIds,path(frame)+"/entityIds",id => members.has(id) && !assigned.has(id));
    for (const id of frame.entityIds) assigned.add(id);
  }
  const relationships = unique(view.relationships ?? [],path,report);
  if (view.relationships) view.relationships = view.relationships.filter(row => {
    let valid = true;
    checkSources(row,path,report);
    for (const end of [row.from,row.to]) {
      if (!members.has(end.entityId)) {
        report("contract-dangling-ref",path(end)+"/entityId","Choose an entity in this view.");
        valid = false;
      } else if (end.attributeId && !owners.get(end.entityId)?.has(end.attributeId)) {
        report("ownership-conflict",path(end)+"/attributeId","Choose a field of this endpoint.");
        valid = false;
      }
    }
    if (!valid) relationships.delete(row.id);
    return valid;
  });
  if (view.specialisations) {
    unique(view.specialisations,path,report);
    view.specialisations = view.specialisations.filter(row => {
      const valid = members.has(row.supertypeId);
      if (!valid) report("contract-dangling-ref",path(row)+"/supertypeId","Choose a supertype in this view.");
      row.subtypeIds = refs(row.subtypeIds,path(row)+"/subtypeIds",id => id !== row.supertypeId && members.has(id));
      return valid && row.subtypeIds.length >= 1;
    });
  }
  if (view.exclusiveArcs) {
    unique(view.exclusiveArcs,path,report);
    view.exclusiveArcs = view.exclusiveArcs.filter(arc => {
      const valid = members.has(arc.entityId);
      if (!valid) report("contract-dangling-ref",path(arc)+"/entityId","Choose an entity in this view.");
      arc.relationshipIds = refs(arc.relationshipIds,path(arc)+"/relationshipIds",id => {
        const r = relationships.get(id);
        return r?.from.entityId === arc.entityId || r?.to.entityId === arc.entityId;
      });
      return valid && arc.relationshipIds.length >= 2;
    });
  }
  const g = view.geometry;
  if (g) for (const [key,index] of [["entities",members],["frames",frames],["relationships",relationships]] as const)
    for (const id of Object.keys(g[key] ?? {}).sort()) if (!index.has(id)) {
      delete g[key]![id];
      report("contract-dangling-ref",path(g)+"/"+key+"/"+pointer(id),"Choose a geometry owner in this view.");
    }
  return { members, frames, relationships };
}

function checkHover(doc: Document, owners: Fields, views: Map<string,ReturnType<typeof checkView>>,
  ambiguous: Set<string>, report: Report) {
  if (!doc.hover) return;
  const lineage = {
    members: new Set(owners.keys()), links: new Set(doc.lineage?.links.map(l => l.id)),
    bands: new Set(doc.lineage?.bands.map(b => b.id)),
  };
  for (const key of Object.keys(doc.hover).sort()) {
    const here = "/hover/"+pointer(key);
    const [name,kind,id] = key.split(":") as [string,string,string];
    const view = views.get(name);
    const members = name === "lineage" ? lineage.members : view?.members;
    const count = kind === "attribute" && members
      ? [...members].filter(owner => owners.get(owner)?.has(id)).length : 0;
    const found = kind === "entity" ? members?.has(id) : kind === "attribute" ? count === 1
      : kind === "band" ? name === "lineage" && lineage.bands.has(id)
      : kind === "link" ? name === "lineage" && lineage.links.has(id)
      : kind === "frame" ? view?.frames.has(id) : view?.relationships.has(id);
    if (ambiguous.has(name) || count > 1 || !found) {
      report(ambiguous.has(name) || count > 1 ? "ambiguous-hover" : "contract-dangling-ref",here,
        "Description omitted. Choose a unique target in this view.");
      delete doc.hover[key];
      continue;
    }
    const { described, truncated, ...content } = doc.hover[key]!;
    const strings = [content.title,content.excerpt,content.provenance,...(content.properties ?? []).flatMap(p => [p.label,p.value])];
    if (described && (!content.title?.trim() || strings.some(s => s && (
      /^(?:(?:entity|occurrence):[\w.:/-]+|[0-9A-HJKMNP-TV-Z]{26}|[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12})$/iu.test(s.trim()) ||
      /<(?:[a-z!/?][^>]*>)/iu.test(s))))) {
      report("hover-invalid",here,"Description omitted. Supply valid display text.");
      delete doc.hover[key];
    } else if (described && utf8Size(canonicalBytes(content)) > 2048)
      report("contract-hover-oversize",here,"Description exceeds 2048 bytes. Shorten the supplied text.");
  }
}

/** Contract conversion only. Profile binding and the painter operate on this ordered projection. */
export function convertOntologyExplorer(input: unknown, options: ExplorerReadOptions = {}): ExplorerConversion {
  const { value:doc, diagnostics, sha256, origins, ambiguousGapRefs } = readDocument(input,options);
  const result: ExplorerConversion = { diagnostics, inspector:[], sourcePaths:{} };
  if (!doc || !sha256) return result;
  if (ambiguousGapRefs.size) result.ambiguousGapRefs = [...ambiguousGapRefs];
  result.document = doc;
  result.documentSha256 = sha256;
  const report = reporter(diagnostics,"contract");
  const path: Path = row => origins.get(row)!;
  const entities = unique(doc.entities,path,report);
  hierarchy(entities,"parentId",path,report);
  hierarchy(entities,"supertypeId",path,report);
  const owners: Fields = new Map();
  for (const entity of doc.entities) {
    checkSources(entity,path,report);
    const fields = new Map<string,Attribute>();
    owners.set(entity.id,fields);
    function collect(rows: Attribute[]) {
      const retained: Attribute[] = [];
      for (const field of rows) {
        if (fields.has(field.id)) {
          report("duplicate-id",path(field),"Field omitted. Supply a unique field and name.");
          continue;
        }
        retained.push(field);
        fields.set(field.id,field);
        if (field.attributes) collect(field.attributes);
      }
      rows.length = retained.length;
      retained.forEach((field,i) => { rows[i] = field; });
    }
    collect(entity.attributes);
  }
  for (const fields of owners.values()) for (const field of fields.values()) {
    if (field.fk && !owners.get(field.fk.entityId)?.has(field.fk.attributeId)) {
      report("ownership-conflict",path(field)+"/fk","Choose a field belonging to the referenced entity.");
      field.fk = null;
    }
  }
  const lineage = doc.lineage;
  const lanes = unique(lineage?.lanes ?? [],path,report);
  const levels = new Set<number>();
  [...lanes.values()].forEach((lane,i) => {
    const level = lane.levelId ?? i+1;
    if (levels.has(level)) report("duplicate-id",path(lane)+"/levelId","Choose a unique level number.");
    levels.add(level);
  });
  const bands = unique(lineage?.bands ?? [],path,report);
  const invalidBands = hierarchy(bands,"parentBandId",path,report);
  for (const b of bands.values()) {
    if (!lanes.has(b.laneId)) report("unknown-lane",path(b)+"/laneId","Choose an existing level.");
    if (b.parentBandId && bands.get(b.parentBandId)?.laneId !== b.laneId) {
      report("ownership-conflict",path(b)+"/parentBandId","Choose a parent band on the same level.");
      invalidBands.add(b.id);
      delete b.parentBandId;
    }
  }
  // A descendant of a conflicting parent has no trustworthy display chain.
  for (const band of bands.values()) {
    let parent = band.parentBandId;
    while (parent && !invalidBands.has(parent)) parent = bands.get(parent)?.parentBandId;
    if (parent) invalidBands.add(band.id);
  }
  for (const entity of doc.entities) {
    const band = entity.bandId ? bands.get(entity.bandId) : undefined;
    const laneId = entity.laneId ?? band?.laneId;
    const valid = laneId && lanes.has(laneId) && (!entity.bandId || (!invalidBands.has(entity.bandId) && band?.laneId === laneId));
    if (lineage && !valid) report("unknown-lane",path(entity),"Ungrouped entity. Check the level and band.");
    result.inspector.push({entity,ref:explorerLocalId([doc.id,"lineage","entity",entity.id]),...(valid ? {laneId} : {})});
  }
  for (const link of unique(lineage?.links ?? [],path,report).values()) {
    checkSources(link,path,report);
    for (const end of ["from","to"] as const) {
      const owner = owners.get(link[`${end}Id`]);
      const field = link[`${end}AttributeId`];
      if (!owner) report("dangling-end",path(link)+"/"+end+"Id","Unresolved link. Check both entities and levels.");
      else if (field && !owner.has(field))
        report("ownership-conflict",path(link)+"/"+end+"AttributeId","Choose a field belonging to this endpoint.");
    }
  }
  const views = new Map<string,ReturnType<typeof checkView>>();
  const names = new Set(["lineage"]), ambiguous = new Set<string>();
  for (const view of doc.erd?.views ?? []) {
    if (names.has(view.id)) ambiguous.add(view.id);
    names.add(view.id);
  }
  for (const view of unique(doc.erd?.views ?? [],path,report).values()) {
    if (view.id === "lineage") report("ambiguous-hover",path(view)+"/id","Choose a distinct view name.");
    views.set(view.id,checkView(view,owners,path,report));
  }
  checkHover(doc,owners,views,ambiguous,report);
  function locate(value: unknown, here: string) {
    if (!value || typeof value !== "object") return;
    if (origins.has(value)) result.sourcePaths[here] = path(value);
    if (Array.isArray(value)) value.forEach((v,i) => locate(v,here+"/"+i));
    else for (const [key,v] of Object.entries(value)) if (here || key !== "meta") locate(v,here+"/"+pointer(key));
  }
  locate(doc,"");
  return result;
}
