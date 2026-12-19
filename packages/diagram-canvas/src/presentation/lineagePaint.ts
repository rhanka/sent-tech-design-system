import { canonicalBytes, canonicalise } from "@sentropic/diagram-core";
import type { Rect, Vec2 } from "../transform.js";
import { ENTITY_CARD_GEOMETRY as m, ENTITY_CARD_INDENT_STEP, lineageCardPaint as card } from "./entityCard.js";
import { ellipsizeErdText, erdTextWidth } from "./erd.js";
import { coverageStyles, coverageLabel, lineageCoverage } from "./lineageCoverage.js";
import { lineageLinkPaint } from "./lineage.js";
import { lineageAnnotations, type LineageLayout, type LineageRoute } from "./lineageLayout.js";
import { escapeXml as esc } from "./xmlEscape.js";

const ink = "var(--st-semantic-text-primary,#172033)";
const secondary = "var(--st-semantic-text-secondary,#475569)";
const blue = "var(--st-semantic-border-interactive,#2563eb)";
const red = coverageStyles["not-covered"].ink;
type Shape =
  | {kind:"rect";fill:string;stroke:string;weight:number;surface:boolean}
  | {kind:"text";fill:string;text:string;baseline:number;size:number;bold:boolean}
  | {kind:"path";points:readonly Vec2[];stroke:string;weight:number;dash:string;phase:number;fill:string};
export type LineageOp = Shape & {owner:string;ordinal:number;z:number;bounds:Rect};
export interface LineageHit {owners:string[];bounds:Rect;ordinal:number;points?:readonly Vec2[]}
interface Wrapper {owner:string;record?:string;rank?:number;label?:string;link?:string}
export interface LineageStream {
  accessibleName?: string;
  version:"lineage-ops@1";
  width:number;
  height:number;
  ops:LineageOp[];
  wrappers:Wrapper[];
  hits:LineageHit[];
}

/** Validate before any conversion can hide a Map, accessor or array hole. */
export function lineageBytes(tree:unknown) {
  const bytes = canonicalBytes(tree);
  function ordinary(value:unknown) {
    if (value === null || typeof value !== "object") return;
    if (Object.getPrototypeOf(value) !== (Array.isArray(value) ? Array.prototype : Object.prototype))
      throw new Error("Expected plain lineage data");
    for (const child of Object.values(value)) ordinary(child);
  }
  ordinary(tree);
  if (canonicalise(JSON.parse(JSON.stringify(tree))) !== bytes) throw new Error("Lossy lineage data");
  return bytes;
}

export function lineageOperations(layout:LineageLayout,locale = "en"):LineageStream {
  const fr = locale==="fr";
  const gap = fr ? "Écart" : "Gap";
  const {width,height,boxes,routes} = layout;
  const ops:LineageOp[] = [], wrappers:Wrapper[] = [], hits:LineageHit[] = [];
  let owner = "", z = 0;
  function emit(shape:Shape,bounds:Rect) {
    ops.push({...shape,owner,z,ordinal:ops.length,bounds});
  }
  function rect(x:number,y:number,width:number,height:number,fill:string,stroke="none",weight=0,surface=false) {
    emit({kind:"rect",fill,stroke,weight,surface},{x,y,width,height});
  }
  function text(value:string,x:number,baseline:number,size=18,fill=ink,bold=false,align:"left"|"right"|"center"="left") {
    const width = erdTextWidth(value,undefined,size);
    const left = x - (align==="right" ? width : align==="center" ? width/2 : 0);
    emit({kind:"text",text:value,baseline,size,fill,bold},{x:left,y:baseline-size,width,height:size+3});
  }
  function path(points:readonly Vec2[],stroke:string,dash="",weight=3.5,fill="none") {
    const xs = points.map(p=>p.x), ys = points.map(p=>p.y);
    const x = Math.min(...xs)-weight/2, y = Math.min(...ys)-weight/2;
    emit({kind:"path",points,stroke,dash,phase:0,weight,fill},
      {x,y,width:Math.max(...xs)-x+weight/2,height:Math.max(...ys)-y+weight/2});
  }
  function hit(owners:string[]) {
    const op = ops.at(-1)!;
    hits.push({owners,bounds:op.bounds,ordinal:op.ordinal,...op.kind==="path" ? {points:op.points} : {}});
  }
  const lanes = new Map(boxes.filter(b=>b.node.kind==="lane").map(b=>[b.node.rank,b]));
  for (const b of boxes) if (b.node.kind==="band" && !b.node.collapsed) {
    owner = "frame-"+b.node.key;
    rect(b.x,b.y,b.width,b.frameHeight,card.paper,card.border,1);
  }

  function connector(r:LineageRoute) {
    const {group:g,points,side} = r;
    const {link} = g;
    owner = "route-"+g.id;
    wrappers.push({owner,link:g.id});
    const style = lineageLinkPaint(g.distance,link.match);
    const p = points[0]!, q = points.at(-1)!;
    const line = (v:readonly Vec2[],stroke=style.ink,dash=style.dash ?? "")=>{
      path(v,stroke,dash);
      hit(g.members);
    };
    const ticks = (x:number,y:number)=>{
      line([{x,y:y-8},{x,y:y+8}],red,"");
    };
    const {title,review,mark,broken,badges} = lineageAnnotations(g,locale);
    const annotation = (value:string,offset:number,color:string)=>{
      text(value,p.x+side*offset,p.y-5,14,color,true,side>0 ? "left" : "right");
      hit(g.members);
    };
    annotation(title,6,g.unresolved ? red : secondary);
    if (link.toRemove) annotation("×",review,red);
    if (g.unresolved) {
      line(points,red,"");
      ticks(q.x-9,q.y);
      ticks(q.x,q.y);
      return;
    }
    const runs:{first:number;last:number}[] = [];
    for (const rank of g.ranks) {
      const prev = runs.at(-1);
      if (prev && prev.last+side === rank) prev.last=rank;
      else runs.push({first:rank,last:rank});
    }
    // A missing intermediate level is witnessed only on a clear transverse run.
    // Hidden or projected-away crossings fall back to the source dock.
    const cuts = runs.flatMap(({first,last})=>{
      const a = lanes.get(first), b = lanes.get(last);
      if (!a || !b || points.length !== 6) return [];
      const x1 = a.x+(side<0 ? a.width : 0), x2 = b.x+(side>0 ? b.width : 0);
      return (x1-points[2]!.x)*side>0 && (points[3]!.x-x2)*side>0 ? [{x1,x2}] : [];
    });
    function cut(x1:number,x2:number,y:number) {
      const centre = (x1+x2)/2, l = centre-side*24, h = centre+side*24;
      line([{x:x1,y},{x:l,y}],red);
      line([{x:h,y},{x:x2,y}],red);
      ticks(l,y);
      ticks(h,y);
      text(gap,centre,y+5,14,red,true,"center");
      hit(g.members);
    }
    if (cuts.length) {
      const y = points[2]!.y;
      let run = points.slice(0,3);
      for (const {x1,x2} of cuts) {
        line([...run,{x:x1,y}]);
        cut(x1,x2,y);
        run = [{x:x2,y}];
      }
      line([...run,...points.slice(3)]);
    } else if (broken) {
      const x1 = p.x+side*mark, x2 = p.x+side*(mark+104);
      line([p,{x:x1,y:p.y}]);
      cut(x1,x2,p.y);
      line([{x:x2,y:p.y},...points.slice(1)]);
    } else line(points);
    if (runs.length>cuts.length) annotation("─┤ "+gap+" ├─",mark,red);
    for (const {text,ink,offset,partial} of badges) {
      if (partial) {
        const y = p.y-10;
        line([{x:p.x+side*(offset-40),y},{x:p.x+side*(offset-8),y}],style.ink,"2 5");
      }
      annotation(text,offset,ink);
    }
    if (link.family==="flow") {
      const dir = Math.sign(q.x-points.at(-2)!.x);
      path([q,{x:q.x-dir*12,y:q.y-6},{x:q.x-dir*12,y:q.y+6},q],"none","",0,style.ink);
      hit(g.members);
    }
  }
  z = 1;
  routes.forEach(connector);

  z = 2;
  for (const {node:n,x,y,width:w,height:h} of boxes) {
    owner = n.key;
    const model = n.card;
    wrappers.push({owner,label:n.label,...n.record ? {record:n.record} : {rank:n.rank}});
    const left = x+m.padding, right = x+w-m.padding;
    if (model) {
      rect(x,y,w,h,card.paper,card.border,2,true);
      hit([owner]);
      rect(x+1,y+1,w-2,m.headerHeight,card.subtle);
      const {title,titleFontSize,kind} = model.header;
      // Chromium's 24px system title spans 33 units (26 above the
      // baseline). Keep its descenders inside the 36-unit header.
      text(title,left,y+Math.round(m.headerHeight/2+titleFontSize/3),titleFontSize,card.ink,true);
      if (kind) text(kind,right,y+25,m.fontSize,secondary,false,"right");
      model.rows.forEach((row,i)=>{
        const top = y+model.headerHeight+i*m.rowHeight;
        if (i%2) rect(x+1,top,w-2,m.rowHeight,card.subtle);
        path([{x,y:top},{x:x+w,y:top}],card.border,"",1);
        const base = top+17;
        if (row.kind === "overflow") text("+"+row.hiddenCount+(fr ? " de plus" : " more"),left,base,16,secondary);
        if (row.kind !== "attribute") return;
        const start = left+row.indent*ENTITY_CARD_INDENT_STEP;
        if (row.badges.length) text(row.badges.join("/"),start,base,16,blue);
        text(row.name[0] ?? "",start+model.keyWidth,base);
        if (row.type?.[0]) text(row.type[0],right,base,18,secondary,false,"right");
        hits.push({owners:[owner,row.id],bounds:{x,y:top,width:w,height:m.rowHeight},ordinal:ops.length-1});
      });
      rect(x,y,m.accentWidth,h,card.accent);
    } else {
      rect(x,y,w,h,card.subtle,card.border,1);
      hit([owner]);
      const count = String(n.members.length);
      text(ellipsizeErdText(n.label,w-100).line,left,y+24,18,n.kind==="lane" ? blue : ink,true);
      text(count,right,y+24,18,secondary,true,"right");
    }
    let base = y+m.headerHeight+(model?.rows.length ?? 0)*m.rowHeight+17;
    if (n.collapsed) {
      text(n.members.length+(fr ? " nœuds · " : " nodes · ")+n.internal.length+(fr ? " liens internes" : " internal links"),left,base,15,secondary);
      base+=m.rowHeight;
    }
    for (const c of lineageCoverage(n.gaps,"entity")) {
      const label = coverageLabel(c.status,locale);
      const {glyph,ink} = coverageStyles[c.status];
      text(glyph+" "+label+" ("+c.count+")",left,base,16,ink);
      hit([owner,...n.gaps.filter(g=>g.status===c.status).map(g=>g.id)]);
      base+=m.rowHeight;
    }
  }
  return {...fr ? {accessibleName:"Vue du lignage. Les liens et les champs suivent."} : {},version:"lineage-ops@1",width,height,ops,wrappers,hits:hits.reverse()};
}

/** Pure replay of trusted, prepared primitives. No measurements or SVG parsing. */
export function writeLineageSvg(stream:LineageStream,scope?:string,frame=false) {
  const {width,height,ops,wrappers} = stream;
  const groups = new Map(wrappers.map(g=>[g.owner,g]));
  let out = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" preserveAspectRatio="xMinYMin meet" role="${scope ? "group" : "img"}" aria-label="${esc(stream.accessibleName ?? "Lineage overview. Full links and fields follow.")}" font-family="system-ui,sans-serif">`;
  let owner = "", close = "";
  for (const op of ops) {
    if (owner !== op.owner) {
      out+=close;
      owner = op.owner;
      const g = groups.get(owner);
      close = g ? "</g>" : "";
      if (g?.record && scope) {
        const attr = `data-key="${esc(g.record)}" aria-label="${esc(g.label!)}" tabindex="0"`;
        out+=frame ? `<g role="button" ${attr}>` : `<a href="#${esc(scope)}-${esc(g.record)}" ${attr}>`;
        out+='<g data-entity-card="">';
        close=frame ? "</g></g>" : "</g></a>";
      } else if (g) out+=g.link ? `<g data-link="${esc(g.link)}">` : `<g class="lane-${g.rank ?? 0}">`;
    }
    const {x,y,width:w,height:h} = op.bounds;
    if (op.kind === "text") {
      out+=`<text x="${x}" y="${op.baseline}" fill="${op.fill}" font-size="${op.size}" textLength="${w}" lengthAdjust="spacingAndGlyphs"${op.bold ? ' font-weight="650"' : ""}>${esc(op.text)}</text>`;
    } else if (op.kind === "rect") {
      out+=`<rect${op.surface ? ' data-entity-card-surface=""' : ""} x="${x}" y="${y}" width="${w}" height="${h}" fill="${op.fill}" stroke="${op.stroke}" stroke-width="${op.weight}"/>`;
    } else {
      const dash = op.dash ? ` stroke-dasharray="${op.dash}" stroke-dashoffset="${op.phase}"` : "";
      out+=`<path d="M${op.points.map(p=>p.x+" "+p.y).join("L")}" stroke="${op.stroke}" stroke-width="${op.weight}" fill="${op.fill}"${dash}/>`;
    }
  }
  return out+close+"</svg>";
}
