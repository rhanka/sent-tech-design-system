import { type NormalizedExplorerEntity, type ExplorerGap, digestOfPreimage, ONTOLOGY_EXPLORER_SHA256, ONTOLOGY_GAPS_SHA256,
  type ExplorerConversion } from "@sentropic/diagram-core";
import { LAYOUT_ENGINE_VERSION } from "../layout/fingerprint.js";
import { ENTITY_CARD_GEOMETRY } from "./entityCard.js";
import { measureLineageCard, buildLineageModel, type LineageInputs } from "./lineageModel.js";
import { layoutLineage } from "./lineageLayout.js";
import { lineageBytes, lineageOperations, writeLineageSvg } from "./lineagePaint.js";

function freeze<T>(tree:T):T {
  if (tree && typeof tree==="object" && !Object.isFrozen(tree)) {
    for (const child of Object.values(tree)) freeze(child);
    Object.freeze(tree);
  }
  return tree;
}

export interface LineageDisplay {
  scope:string;
  locale?:string;
  mode?:"light"|"dark"|"auto";
  widthClass?:string;
  /** A second static state shares the index and must not duplicate card controls. */
  indexOnly?:boolean;
}

/** Prepare one immutable state. Camera and selection are outside this key. */
export function prepareLineageFigure(source:ExplorerConversion,inputs:LineageInputs,display:LineageDisplay) {
  const model = buildLineageModel(source,inputs,display.locale);
  const layout = layoutLineage(model,display.locale);
  const {width,height,omitted,ledger} = layout;
  const stream = lineageOperations(layout,display.locale);
  const {hits,...paint} = stream;
  const {hiddenRanks,hiddenGaps,exclusions} = model;
  const geometry = lineageBytes({
    version:"lineage-geometry@1",width,height,hiddenRanks,hiddenGaps,exclusions,
    gutters:layout.gutters,ledger,omitted,
    boxes:layout.boxes.map(({node,x,y,width,height,frameHeight})=>({
      x,y,width,height,frameHeight,key:node.key,rank:node.rank,kind:node.kind,collapsed:node.collapsed,
      members:node.members,internal:node.internal,gaps:node.gaps.map(g=>g.id),card:node.card ?? null,
    })),
    routes:layout.routes.map(({group,points})=>({
      id:group.id,from:group.from,to:group.to,points,members:group.members,distance:group.distance,
    })),
  });
  const binding = {
    profile:{...model.pin}, engine:LAYOUT_ENGINE_VERSION,writer:stream.version,version:"lineage-geometry@1",
    schema:ONTOLOGY_EXPLORER_SHA256,gapSchema:ONTOLOGY_GAPS_SHA256,source:source.documentSha256!,
    semantic:digestOfPreimage(model.semantic),views:digestOfPreimage([model.membership,model.refinement]),
    gaps:digestOfPreimage([inputs.joined?.manifest ?? null,inputs.omissions ?? []]),
    folds:layout.boxes.filter(b=>b.node.collapsed).map(b=>b.node.key),hiddenRanks,
    ...(inputs.headerOnly ? {headerOnly:true} : {}),indexOnly:!!display.indexOnly,scope:display.scope,locale:display.locale ?? "en",mode:display.mode ?? "auto",
    widthClass:display.widthClass ?? "wide",scale:1,metrics:{...ENTITY_CARD_GEOMETRY},
    palette:"explorer-fallback@1",font:"system-ui@0.6em",
  };
  const counts = {
    links:ledger.length,groups:layout.routes.filter(r=>!r.group.unresolved).length,
    drawn:ledger.filter(l=>l.disposition==="drawn").length,
    internal:ledger.filter(l=>l.disposition==="internal").length,
    unresolved:ledger.filter(l=>l.disposition==="unresolved").length,
    hidden:ledger.filter(l=>l.disposition==="hidden").length,
    hiddenEntities:exclusions.filter(e=>e.reason==="hidden").length,
    hiddenGaps:hiddenGaps.length,
    // Legacy omissions mark intermediate ranks, not companion records.
    gaps:Object.values(inputs.joined?.entities ?? {}).flat().length+ledger.reduce((s,l)=>s+l.gapIds.length,0),
    unrouted:ledger.filter(l=>l.disposition==="unrouted").length,
    conflicts:layout.conflicts.length,
  };
  const svg = writeLineageSvg(stream,display.indexOnly ? undefined : display.scope);
  return freeze({geometry,paintBytes:lineageBytes(paint),hitBytes:lineageBytes(hits),stream,
    svg,frameSvg:display.indexOnly ? svg : writeLineageSvg(stream,display.scope,true),
    width,height,counts,binding,ledger,omitted,
    internal:layout.boxes.filter(b=>b.node.internal.length).map(({node:n})=>({
      label:n.label,links:n.internal,gaps:n.gaps.map(g=>g.id),
    })),
  });
}

export type PreparedLineageFigure = ReturnType<typeof prepareLineageFigure>;

export function prepareLineageCard(entity:NormalizedExplorerEntity,gaps:ExplorerGap[]) {
  const card = measureLineageCard(entity,gaps);
  const box = {x:2,y:2,width:card.width,height:card.height,frameHeight:card.height,
    node:{key:"standalone",rank:0,kind:"card" as const,label:entity.label,children:[],members:[entity.id],
      internal:[],gaps,collapsed:false,card}};
  const stream = lineageOperations({width:card.width+4,height:card.height+4,boxes:[box],routes:[],
    ledger:[],omitted:[],gutters:[],conflicts:[]});
  return freeze({stream,svg:writeLineageSvg(stream)});
}
