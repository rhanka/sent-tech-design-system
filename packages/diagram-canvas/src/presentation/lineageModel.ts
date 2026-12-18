import {
  lineageKey, projectView, representativeOf, retainLineage,
  type ExplorerConversion, type ExplorerGapJoin, type ExplorerGap, type NormalizedExplorerLineage,
  type NormalizedExplorerAttribute, type NormalizedExplorerEntity, type OccurrenceRef,
} from "@sentropic/diagram-core";
import { measureEntityCard, ENTITY_CARD_GEOMETRY as metric, type EntityCardModel,
  type EntityCardBadge, type EntityCardInputRow } from "./entityCard.js";
import { lineageCoverage } from "./lineageCoverage.js";
import { lineageLinkPaint } from "./lineage.js";

export interface LineageSelection {
  collapsedBands?: readonly string[];
  collapsedEntities?: readonly string[];
  /** Optional levels default to hidden. IDs are independent of display rank. */
  shownLevels?: readonly number[];
}
export interface LineageInputs extends LineageSelection {
  /** Bound the overview without folding membership or losing full records. */
  headerOnly?: boolean;
  joined?: ExplorerGapJoin;
  /** Validated in-memory intermediate rank declarations in link order. */
  omissions?: readonly (readonly number[])[];
}
export interface LineageNode {
  key: string;
  rank: number;
  kind: "lane"|"band"|"card"|"list";
  label: string;
  children: LineageNode[];
  members: string[];
  internal: string[];
  gaps: ExplorerGap[];
  collapsed: boolean;
  card?: EntityCardModel;
  record?: string;
}
type Link = NormalizedExplorerLineage["links"][number];
interface End { key:string; port:string }
export interface LineageGroup {
  id:string;
  from:End;
  to:End;
  members:string[];
  link:Link;
  distance:number;
  ranks:readonly number[];
  gaps:ExplorerGap[];
  unresolved:boolean;
}
export interface LedgerEntry {
  id:string;
  disposition:"drawn"|"internal"|"hidden"|"unresolved"|"unrouted";
  group?:string;
  owner?:string;
  gapIds:string[];
}

function fields(attributes: NormalizedExplorerAttribute[]) {
  const rows: EntityCardInputRow[] = [];
  function visit(items: NormalizedExplorerAttribute[], depth: number) {
    for (const a of items) {
      const indent = Math.min(depth,2);
      const badges:EntityCardBadge[] = [];
      if (a.pk) badges.push("PK");
      if (a.fk) badges.push("FK");
      if (a.uk) badges.push("UK");
      if (!a.nullable) badges.push("NN");
      const children = a.attributes ?? [];
      // Keep the input flat for recursive groups. Their authored count
      // belongs in the heading even if the following rows overflow.
      rows.push({id:a.id,indent,name:a.kind === "group" ? a.name+" ("+children.length+")" : a.name,
        type:a.dataType ?? "",badges});
      visit(children,depth+1);
    }
  }
  visit(attributes,0);
  return rows;
}

export function measureLineageCard(entity:NormalizedExplorerEntity,gaps:ExplorerGap[],folded=false) {
  return measureEntityCard({variant:"lineage",width:metric.lineageCardWidth,title:entity.label,
    kindLabel:entity.kindLabel ?? "",rows:folded ? [] : fields(entity.attributes),
    coverage:lineageCoverage(gaps,"entity")});
}

/** Project from both retained views on each call. Original ranks remain immutable. */
export function buildLineageModel(source: ExplorerConversion, options: LineageInputs = {}, locale = "en") {
  const retained = retainLineage(source);
  const doc = source.document;
  if (!retained || !doc?.lineage) throw new Error("A validated lineage is required");
  if (retained.diagnostics.length) throw new Error("Invalid retained lineage");
  const {lanes,bands,links} = doc.lineage;
  const key = (kind:"lane"|"band"|"entity",id:string) => lineageKey(doc.id,kind,id);
  const bandFolds = new Set((options.collapsedBands ?? bands.filter(b=>b.defaultCollapsed).map(b=>b.id))
    .map(id=>key("band",id)));
  const entityFolds = new Set((options.collapsedEntities ?? []).map(id=>key("entity",id)));
  const membership = projectView(retained.semantic,retained.membership,[...bandFolds]);
  const refinement = projectView(retained.semantic,retained.refinement,[...entityFolds]);
  const ranks = new Map(lanes.map((lane,i)=>[lane.id,i]));
  const hidden = new Set<number>(), hiddenLevels = new Set<number>();
  const nodes = new Map<string,LineageNode>();
  function node(key:string,kind:LineageNode["kind"],rank:number,label:string,collapsed=false) {
    const n:LineageNode = {key,kind,rank,label,collapsed,children:[],members:[],internal:[],gaps:[]};
    nodes.set(key,n);
    return n;
  }
  const columns:LineageNode[] = [];
  lanes.forEach((lane,i)=>{
    const level = lane.levelId ?? i+1;
    if (lane.optional && !options.shownLevels?.includes(level)) {
      hidden.add(i);
      hiddenLevels.add(level);
    } else columns.push(node(key("lane",lane.id),"lane",i,lane.label));
  });
  for (const b of bands) {
    const rank = ranks.get(b.laneId), k = key("band",b.id);
    if (rank !== undefined && !hidden.has(rank) && representativeOf(membership,bandFolds,k) === k)
      node(k,"band",rank,b.label,bandFolds.has(k));
  }
  for (const b of bands) {
    const n = nodes.get(key("band",b.id));
    if (n) nodes.get(b.parentBandId ? key("band",b.parentBandId) : key("lane",b.laneId))?.children.push(n);
  }
  const original = new Map<string,number>(), representatives = new Map<string,OccurrenceRef>();
  const exclusions: {id:string;reason:"ungrouped"|"hidden"|"folded";owner?:string}[] = [];
  const hiddenGaps = new Set<string>();
  const projected = new Map<string,ExplorerGap[]>();
  const members = new Map<string,string[]>();
  function account(gaps:ExplorerGap[],invisible:boolean) {
    for (const gap of gaps) if (invisible || hiddenLevels.has(gap.fromLevel) || hiddenLevels.has(gap.toLevel))
      hiddenGaps.add(gap.id);
  }
  const visibleEntities = new Set(source.inspector.filter(({laneId})=>laneId && !hidden.has(ranks.get(laneId)!))
    .map(({entity})=>key("entity",entity.id)));
  for (const {entity,laneId} of source.inspector) {
    const id = entity.id, k = key("entity",id);
    if (!laneId) { exclusions.push({id,reason:"ungrouped"}); continue; }
    const rank = ranks.get(laneId)!;
    original.set(id,rank);
    const refined = representativeOf(refinement,entityFolds,k);
    const rep = representativeOf(membership,bandFolds,refined);
    const gaps = options.joined?.entities[id] ?? [];
    if (hidden.has(rank) || !visibleEntities.has(refined)) {
      exclusions.push({id,reason:"hidden"});
      account(gaps,true);
      continue;
    }
    representatives.set(id,rep);
    if (rep !== k) exclusions.push({id,reason:"folded",owner:rep});
    if (!members.has(rep)) members.set(rep,[]);
    members.get(rep)!.push(id);
    if (!projected.has(rep)) projected.set(rep,[]);
    projected.get(rep)!.push(...gaps);
    account(gaps,false);
  }
  source.inspector.forEach(({entity,laneId},i)=>{
    const k = key("entity",entity.id);
    if (representatives.get(entity.id) !== k || !laneId) return;
    const rank = original.get(entity.id)!;
    let parent = nodes.get(entity.bandId ? key("band",entity.bandId) : key("lane",laneId))!;
    if (!entity.bandId) {
      const list = "list-"+rank;
      if (!nodes.has(list)) parent.children.push(node(list,"list",rank,locale==="fr" ? "Sans groupe" : "Ungrouped"));
      parent = nodes.get(list)!;
    }
    const n = node(k,"card",rank,entity.label,entityFolds.has(k));
    n.record = "e"+i;
    n.card = measureLineageCard(entity,projected.get(k) ?? [],n.collapsed || options.headerOnly);
    parent.children.push(n);
  });
  for (const [k,ids] of members) {
    const n = nodes.get(k);
    if (n) { n.members = ids; n.gaps = projected.get(k)!; }
  }
  function count(n:LineageNode) {
    for (const child of n.children) { count(child); for (const id of child.members) n.members.push(id); }
  }
  columns.forEach(count);
  const groups = new Map<string,LineageGroup>();
  function end(id:string,field?:string):End {
    const k = representatives.get(id);
    const n = k && nodes.get(k);
    const visible = field && k === key("entity",id) && n?.card?.rows.some(r=>"id" in r && r.id === field);
    return {key:n ? n.key : "",port:visible ? field : ""};
  }
  const ledger = links.map((link,i):LedgerEntry=>{
    const {id,fromId:a,toId:b} = link;
    const from = end(a,link.fromAttributeId), to = end(b,link.toAttributeId);
    const gaps = options.joined?.links[id] ?? [], gapIds = gaps.map(g=>g.id);
    const base = {id,gapIds};
    const invisible = [a,b].some(id=>original.has(id) && !nodes.has(representatives.get(id) ?? ""));
    account(gaps,invisible);
    if (invisible) return {...base,disposition:"hidden"};
    if (!from.key && !to.key) return {...base,disposition:"unresolved"};
    if (from.key === to.key && (a !== b || from.key !== key("entity",a))) {
      nodes.get(from.key)!.internal.push(id);
      nodes.get(from.key)!.gaps.push(...gaps);
      return {...base,disposition:"internal",owner:from.key};
    }
    const unresolved = !from.key || !to.key;
    const delta = unresolved ? 0 : original.get(b)! - original.get(a)!;
    const distance = Math.abs(delta);
    const missing = options.omissions?.[i] ?? [];
    const identity = JSON.stringify([from,to,Math.sign(delta),lineageLinkPaint(distance,link.match).distance,
      link.family ?? null,link.match,link.toRemove,gapIds,missing,unresolved || missing.length ? id : null]);
    let group = groups.get(identity);
    if (!group) {
      group = {id:String(i+1),members:[],from,to,link,distance,ranks:missing,gaps,unresolved};
      groups.set(identity,group);
    }
    group.members.push(id);
    return {...base,disposition:unresolved ? "unresolved" : "drawn",group:group.id};
  });
  return {columns,groups:[...groups.values()],ledger,exclusions,hiddenGaps:[...hiddenGaps],
    hiddenRanks:[...hidden],pin:retained.pin,semantic:retained.semantic,membership,refinement};
}

export type LineageModel = ReturnType<typeof buildLineageModel>;
