import {entityRef,relationRef} from "@sentropic/diagram-core";
import { channelCapacity, channelGap, channelMetrics } from "../layout/channels.js";
import { routeEdges } from "../layout/route.js";
import { checkRouteSpacing, type CheckedRoute } from "../layout/routeSpacing.js";
import { DIAGRAM_SCENE_SPACING as s } from "../layout/spacing.generated.js";
import type { Rect, Vec2 } from "../transform.js";
import { ENTITY_CARD_GEOMETRY as m } from "./entityCard.js";
import { lineageCoverage, coverageLabel, coverageStyles } from "./lineageCoverage.js";
import { erdTextWidth } from "./erd.js";
import type { LineageGroup, LineageModel, LineageNode } from "./lineageModel.js";

const pad = s.containerPadding, pitch = s.routeSpacing, clearance = s.routeBorderClearance;
const snap = (y:number) => Math.ceil(y/pitch)*pitch;
interface Dock {key:string;port:string;side:number;y:number}
interface Run { group:LineageGroup; start:Dock; end:Dock; a:number; b:number; outer:number }
interface Interval {lo:number;hi:number;dock:Dock}
interface Box extends Rect { x:number; width:number; node:LineageNode; frameHeight:number }
export interface LineageRoute extends CheckedRoute { group:LineageGroup; side:number }

export function lineageAnnotations(group:LineageGroup,locale = "en") {
  const label = "#"+group.id+(group.members.length>1 ? " ×"+group.members.length : "");
  const title = group.unresolved ? label+(locale==="fr" ? " Non résolu" : " Unresolved") : label;
  const review = Math.ceil(erdTextWidth(title,undefined,14))+16;
  const mark = review+(group.link.toRemove ? 24 : 0);
  const coverage = lineageCoverage(group.gaps);
  const broken = coverage.some(c=>c.status==="not-covered" && c.spansLevels);
  let width = mark+(broken || group.ranks.length ? 112 : 0);
  const badges = coverage.flatMap(c=>{
    if (c.status==="not-covered" && c.spansLevels) return [];
    const label = coverageLabel(c.status,locale);
    const {glyph,ink} = coverageStyles[c.status];
    const text = glyph+" "+label+(c.count>1 ? " ("+c.count+")" : "");
    const offset = width+(c.status==="partial" ? 42 : 0);
    width = offset+Math.ceil(erdTextWidth(text,undefined,14))+12;
    return [{text,ink,offset,partial:c.status==="partial"}];
  });
  return {title,review,mark,broken,badges,width};
}

// Reserve labels beside the dock, outside the tracks. Additional corridors
// have independent clearance envelopes and never exceed the channel ceiling.
function corridor(intervals:Interval[],leftLabel:number,rightLabel:number) {
  const ends:number[] = [];
  const tracks = new Map<Dock,number>();
  for (const {lo,hi,dock} of intervals.sort((a,b)=>a.lo-b.lo || a.hi-b.hi)) {
    let track = ends.findIndex(end=>lo-end >= pitch);
    if (track < 0) track = ends.length;
    ends[track] = hi;
    tracks.set(dock,track);
  }
  const capacity = channelCapacity(s.gapMax);
  const strips:number[] = [];
  const offsets:number[] = [];
  let width = leftLabel;
  for (let i=0;i<ends.length;i+=capacity) {
    const n = Math.min(capacity,ends.length-i);
    const gap = Math.max(channelGap(n,false,channelMetrics({},true)),2*clearance+(n-1)*pitch);
    strips.push(gap);
    for (let j=0;j<n;j++) offsets.push(width+clearance+j*pitch);
    width += gap;
  }
  return {width:width+rightLabel || m.laneGap,strips,demand:ends.length,
    offset:(dock:Dock)=>offsets[tracks.get(dock)!]!};
}

export function layoutLineage(model:LineageModel,locale = "en") {
  const {columns,groups} = model;
  const boxes:Box[] = [], byKey = new Map<string,Box>();
  const columnOf = new Map<string,number>();
  const docks = new Map<string,Dock[]>();
  function index(n:LineageNode,i:number) {
    columnOf.set(n.key,i);
    for (const child of n.children) index(child,i);
  }
  columns.forEach(index);
  function dock(end:LineageGroup["from"],side:number) {
    const d = {...end,side,y:0};
    if (end.key) {
      if (!docks.has(end.key)) docks.set(end.key,[]);
      docks.get(end.key)!.push(d);
    }
    return d;
  }
  const runs:Run[] = groups.map(group=>{
    const first = group.from.key ? group.from : group.to;
    const last = group.from.key ? group.to : group.from;
    const a = columnOf.get(first.key)!, b = columnOf.get(last.key) ?? a;
    const dir = Math.sign(b-a);
    return {group,a,b,start:dock(first,dir||1),end:dock(last,-dir||1),outer:0};
  });
  // Opposing docks share a lattice in their common gutter. Reserve field
  // centres first. Extra docks extend the opaque header or card surface.
  const busy = columns.map(()=>new Set<number>());
  function place(n:LineageNode,i:number,x:number,top:number):Box {
    const ports = docks.get(n.key) ?? [];
    const fixed = new Map<Dock,number>();
    for (const d of ports) {
      const row = d.port ? n.card?.rows.findIndex(r=>"id" in r && r.id === d.port) : -1;
      if (row !== undefined && row >= 0) fixed.set(d,m.headerHeight+(row+.5)*m.rowHeight);
    }
    let y = snap(top);
    const track = (d:Dock) => busy[d.side > 0 ? i : i-1]!;
    while ([...fixed].some(([d,dy])=>track(d).has(y+dy))) y+=pitch;
    for (const [d,dy] of fixed) {
      if (!track(d).has(y+dy)) { d.y = y+dy; track(d).add(d.y); }
    }
    const summary = n.collapsed ? 1 : 0;
    const body = (n.card?.rows.length ?? 0)+lineageCoverage(n.gaps,"entity").length;
    let height = m.headerHeight+(body+summary)*m.rowHeight;
    for (const d of ports) {
      if (!d.y) {
        d.y = y+pitch;
        while (track(d).has(d.y)) d.y+=pitch;
        track(d).add(d.y);
      }
      height = Math.max(height,d.y-y+12);
    }
    const box:Box = {node:n,x,y,width:m.lineageCardWidth,height,frameHeight:height};
    boxes.push(box);
    byKey.set(n.key,box);
    let bottom = y+height+pad;
    n.children.forEach((child,j)=>{
      if (j) bottom+=child.kind === "card" ? s.gapMinBlock : s.zoneGutter;
      const placed = place(child,i,x+pad,bottom);
      box.width = Math.max(box.width,placed.width+2*pad);
      bottom = placed.y+placed.frameHeight;
    });
    if (n.children.length) box.frameHeight = bottom+pad-y;
    return box;
  }
  const lanes = columns.map((n,i)=>place(n,i,0,pad));
  let bottom = Math.max(pad,...lanes.map(b=>b.y+b.frameHeight))+s.gapMinBlock;
  const intervals = lanes.map(()=>[] as Interval[]);
  const labels = lanes.map(()=>[0,0]);
  for (const run of runs) {
    const {a,b,start,end,group} = run;
    const gutter = (d:Dock,i:number)=>i-(d.side<0 ? 1 : 0);
    const g = gutter(start,a), h = gutter(end,b);
    const side = start.side > 0 ? 0 : 1;
    const label = lineageAnnotations(group,locale).width;
    labels[g]![side] = Math.max(labels[g]![side]!,label);
    if (group.unresolved) continue;
    if (Math.abs(b-a)>1) {
      run.outer = bottom;
      bottom+=s.gapMinBlock;
      intervals[g]!.push({lo:start.y,hi:run.outer,dock:start});
      intervals[h]!.push({lo:end.y,hi:run.outer,dock:end});
    } else intervals[g]!.push({lo:Math.min(start.y,end.y),hi:Math.max(start.y,end.y),dock:start});
  }
  let width = pad;
  const gutters = lanes.map((lane,i)=>{
    const c = corridor(intervals[i]!,labels[i]![0]!,labels[i]![1]!);
    for (const box of boxes) if (box.node.rank === lane.node.rank) box.x+=width;
    width+=lane.width;
    const x = width;
    width+=c.width;
    return {x,width:c.width,strips:c.strips,demand:c.demand,at:(d:Dock)=>x+c.offset(d)};
  });
  const point = (d:Dock) => {
    const box = byKey.get(d.key)!;
    return {x:box.x+(d.side>0 ? box.width : 0),y:d.y};
  };
  const candidates:LineageRoute[] = runs.map(({a,b,start,end,group,outer})=>{
    const p = point(start), q = group.unresolved ? {x:p.x+48,y:p.y} : point(end);
    const x = group.unresolved ? q.x : gutters[a-(start.side<0 ? 1 : 0)]!.at(start);
    const xx = outer ? gutters[b-(end.side<0 ? 1 : 0)]!.at(end) : x;
    const points = group.unresolved ? [p,q] : [p,{x,y:p.y},
      ...outer ? [{x,y:outer},{x:xx,y:outer}] : [],{x:xx,y:q.y},q];
    return {id:group.id,source:start.key,target:end.key,points,group,side:start.side};
  });

  const rects = new Map(boxes.map(({node,x,y,width,height})=>[node.key,{x,y,width,height}]));
  const audit = checkRouteSpacing({rects,routes:candidates});
  const retry = new Set(audit.conflicts.map(c=>c.routes.at(-1)!));
  const accepted = candidates.filter(r=>!retry.has(r.id));
  const omitted:string[] = [];
  for (const route of candidates) {
    if (!retry.has(route.id)) continue;
    // One bounded obstacle-aware retry. A failed search cannot replace
    // the ledger entry with a guessed line or an invented coverage defect.
    const id = relationRef(route.id);
    const start = route.points[0]!, end = route.points.at(-1)!;
    const exit = (p:Vec2,q:Vec2)=>({x:Math.sign(q.x-p.x),y:0});
    const result = routeEdges({
      rects:new Map([...rects.values()].map((r,i)=>[entityRef("box"+i),r])),
      requests:[{id,pairKey:route.id,start,end,startExit:exit(start,route.points[1]!),
        endExit:exit(end,route.points.at(-2)!),passable:new Set(),startStubLength:lineageAnnotations(route.group,locale).width}],
      clearance,routeSpacing:pitch,lanes:{xs:[],ys:[bottom]},avoidFallbackInteriors:true,
      reservedRoutes:accepted.map(r=>r.points),requireComplete:true,
    });
    const points = result.routes.get(id);
    if (points && !result.obstructed.length && !result.escaped.length &&
        !checkRouteSpacing({rects,routes:[...accepted,{...route,points}]}).conflictCount) {
      accepted.push({...route,points});
      bottom+=s.gapMinBlock;
    } else omitted.push(route.id);
  }
  const routes = accepted.sort((a,b)=>Number(a.id)-Number(b.id));
  const ledger = model.ledger.map(row=>row.group && omitted.includes(row.group)
    ? {...row,disposition:"unrouted" as const} : row);
  return {boxes,routes,ledger,omitted,gutters:gutters.map(({x,width,strips,demand})=>({x,width,strips,demand})),
    width:width+pad,height:bottom+pad,conflicts:retry.size ? checkRouteSpacing({rects,routes}).conflicts : audit.conflicts};
}
export type LineageLayout = ReturnType<typeof layoutLineage>;
