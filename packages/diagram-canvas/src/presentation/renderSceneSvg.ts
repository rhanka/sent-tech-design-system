import { renderErdCardSvg } from './erd.js';
import { renderProcessBoxSvg } from './process.js';
import { renderSequenceSvg, sequenceGeometry } from './sequence.js';
import { renderStateBoxSvg } from './lifecycle.js';
/** Standalone server-side SVG, consuming exactly the scene model used by the framework hosts. */
import { diagramToneCssDefaults } from './categoryTone.js';
import {
  connectorStrokeWidth,
  LINK_EMPHASIS_STROKE,
  LINK_EMPHASIS_STROKE_FALLBACK,
  LINK_STROKE,
  LINK_STROKE_FALLBACK,
} from './connectorStyle.js';
import {
  connectorDashArray,
  connectorDashPaint,
  connectorMarkerIds,
  connectorMarkerRef,
  connectorPath,
  DEFAULT_EDGE_CORNER_RADIUS,
  DEFAULT_EDGE_LABEL_SIZE,
  DEFAULT_LINK_STROKE_WIDTH,
  extraConnectorMarkers,
  layoutScene,
  LINK_LEGEND_CORNER_RADIUS,
  linkLegendSwatchGeometry,
  resolveSceneAtPaintZoom,
  sceneConnectorMask,
  sceneFit,
  sceneNodesOnPlane,
  type SceneLayoutInput,
  type SceneNodeModel,
} from './diagramSceneModel.js';
import { PHONE_MAX_WIDTH } from '../layout/types.js';
import { cardLineMeasurer, cardMeasureFromLines, defaultCardMeasure, sceneCardMeasure, projectCardProps, projectZoneProps, type CardLineMeasure } from './diagramCardModel.js';
import { renderCardSvg } from './renderCardSvg.js';
import { archimateEdgeFragments, archimateHeadLayer, archimateNodeFragment, archimateNodeLinkDecoration, isArchimateNode } from './archimate-fragment.js';
import { ARCHIMATE_MAX_DISPLAY_SCALE, ARCHIMATE_MIN_READABLE_SCALE, isArchimateDocument, withArchimateMetrics } from '../layout/archimateGeometry.js';
import { renderZoneSvg } from './renderZoneSvg.js';
import { getDiagramGlyph } from './registry.js';
import {
  combUniqueBranchPoints,
  defaultExternalMarkPlacement,
  DIAGRAM_LINK_FOCUS_CSS,
  diagramLinksEqual,
  resolveDiagramSceneLinks,
  svgIdPrefixOf,
  wrapSvgEdgeWithLink,
  wrapSvgNodeWithLink,
  type DiagramEntityLink,
  type DiagramLinksInput,
} from './svgLinks.js';
export interface RenderSceneSvgOptions {
  readonly measure?: CardLineMeasure;
  readonly title?: string;
  readonly fitToWindow?: boolean;
  readonly windowHeight?: number;
  /** Optional navigation links for entities (and optionally relations). */
  readonly links?: DiagramLinksInput;
  /** Optional deterministic prefix for SVG `<defs>` IDs (avoids collisions across multiple inline SVGs). */
  readonly idPrefix?: string;
}
const escape = (text:string) => text.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
export function renderSceneSvg(rawInput: SceneLayoutInput, options: RenderSceneSvgOptions = {}) {
  const resolvedLinks=resolveDiagramSceneLinks(options.links);
  const archimateMetrics=withArchimateMetrics(rawInput.document,rawInput.metrics);
  const input:SceneLayoutInput=archimateMetrics===undefined?rawInput:{...rawInput,metrics:archimateMetrics};
  const fallback=sceneCardMeasure(defaultCardMeasure);
  const measureFor=(folded:boolean):CardLineMeasure=>options.measure??(input.measureLines===undefined?fallback:cardMeasureFromLines(input.measureLines,folded));
  const measure=measureFor(false);
  const measuredInput={...input,measureLines:options.measure===undefined?input.measureLines??cardLineMeasurer(measure):cardLineMeasurer(measure)};
  const result=layoutScene(measuredInput);
  if(result.status!=='laid-out') throw new Error('Scene refused: '+JSON.stringify(result.refusals));
  const viewportWidth=input.targetWidth??1440;
  const viewport={viewWidth:viewportWidth,windowHeight:options.windowHeight??900,fitToWindow:options.fitToWindow??false,...(isArchimateDocument(input.document)?{maxDisplayScale:ARCHIMATE_MAX_DISPLAY_SCALE,minReadableScale:ARCHIMATE_MIN_READABLE_SCALE}:{}),...(result.fit.narrowCards?{portrait:true,...(input.minReadableScale===undefined||isArchimateDocument(input.document)?{}:{minReadableScale:input.minReadableScale})}:{})};
  // sequence@1 paints its own time-space matrix: lifelines, message rows,
  // activations and frames are geometry, not routed connectors.
  if(input.document.profileRefs.length===1&&input.document.profileRefs[0]==='sequence@1'){
    // Same resolved measurer the layout used, so a wrapped header or label
    // never disagrees with the box the layout sized from it.
    const lines=measuredInput.measureLines;
    const geometry=sequenceGeometry(input.document,lines===undefined?undefined:(request)=>({width:lines(request).width}));
    const svg=renderSequenceSvg(input.document,geometry,options.links===undefined?undefined:{links:options.links,...(options.title===undefined?{}:{title:options.title})});
    // The scene model stays part of the result for every profile: its bounds
    // are the drawing, which is what a host camera frames.
    const scene=resolveSceneAtPaintZoom(result,measuredInput,{...viewport,maxDisplayScale:1},true);
    return {svg,result,scene};
  }
  const isProcess=input.document.profileRefs.length===1&&(input.document.profileRefs[0]==='process@1'||input.document.profileRefs[0]==='dataflow@1'||input.document.profileRefs[0]==='state@1');
  // DESIGN-r2 §6.1: the ERD grid plan commits its own scale, so the camera must
  // not fit the same drawing a second time. Pinning both the display cap and the
  // readable floor to the planned scale makes the applied zoom exactly `plan.scale`;
  // without it the 0.62 default cap would silently unzoom a committed skeleton.
  const erdScale=result.fit.erdScale;
  const resolvedViewport=isProcess?{...viewport,maxDisplayScale:1}
    :erdScale===undefined?viewport
    :{...viewport,maxDisplayScale:erdScale,minReadableScale:erdScale};
  // Defect B (rapport fixe + défilement): r7 heads, label clearances and
  // cutouts sized at the actual paint zoom (shared helper, also used by the
  // live hosts), so the 3.5/2 and 5/2 ratios hold in every state.
  const scene=resolveSceneAtPaintZoom(result,measuredInput,resolvedViewport,isProcess);
  const box=scene.bounds??{x:0,y:0,width:1,height:1};
  const fit=sceneFit({bounds:box,...resolvedViewport,...(isProcess&&!viewport.fitToWindow?{viewHeight:Math.max(1,box.height+16)}:{})});
  // Defect A F3: below the phone width, shift the painted scene so its
  // western edge sits at x=0 (viewBox xmin = -2) instead of dragging the
  // viewBox origin negative. Wide keeps the authored coordinates.
  const westShift=viewportWidth<=PHONE_MAX_WIDTH&&box.x<0?-box.x:0;
  const viewX=box.x+westShift-2;
  // Defect B: r7 shafts, leaders and legend swatches are world-unit geometry
  // (no vector-effect), so the validated ratio holds at every zoom. v1 and
  // flow scenes keep their pinned paint (REQ-R7-28).
  const worldStrokes=scene.r7Connectors&&!isProcess;
  const cornerRadius=input.metrics?.edgeCornerRadius??DEFAULT_EDGE_CORNER_RADIUS;
  const linkStrokeWidth=input.metrics?.linkStrokeWidth??(isProcess?2.5:DEFAULT_LINK_STROKE_WIDTH);
  const processMetrics=isProcess&&input.metrics?.linkStrokeWidth===undefined?{...input.metrics,linkStrokeWidth:2.5,linkRelatedStrokeWidth:2.5,linkEmphasisStrokeWidth:2.5}:input.metrics;
  const restingInk=isProcess?'var(--st-component-diagramScene-edgeStroke, #64748b)':LINK_STROKE;
  const edgeLabelSize=scene.overviewEdgeLabelSize??(scene.r7Connectors ? input.metrics?.edgeLabelSize : undefined)??(isProcess ? 12 : DEFAULT_EDGE_LABEL_SIZE);
  const archimateShafts=archimateEdgeFragments(scene.edges,{radius:cornerRadius,ink:restingInk});
  const edgeLinkOf=(edge:typeof scene.edges[number]):DiagramEntityLink|undefined=>{
    if(resolvedLinks===undefined||resolvedLinks.edges.size===0)return undefined;
    const bundleIds=edge.bundle!==undefined&&edge.bundle.members.length>1
      ?edge.bundle.members.map(member=>member.relation)
      :edge.bundledRelations!==undefined&&edge.bundledRelations.length>1
        ?edge.bundledRelations
        :undefined;
    if(bundleIds!==undefined){
      const first=resolvedLinks.edges.get(bundleIds[0]!);
      if(first===undefined)return undefined;
      return bundleIds.every(relId=>diagramLinksEqual(resolvedLinks.edges.get(relId),first))?first:undefined;
    }
    return edge.relation===undefined?undefined:resolvedLinks.edges.get(edge.relation);
  };
  const combGroups=new Map<string,(typeof scene.edges[number])[]>();
  if(resolvedLinks!==undefined&&resolvedLinks.edges.size>0){
    for(const edge of scene.edges){
      if(edge.combCarrier===undefined)continue;
      const list=combGroups.get(edge.combCarrier);
      if(list===undefined)combGroups.set(edge.combCarrier,[edge]);
      else list.push(edge);
    }
  }
  const combHeterogeneous=new Set<string>();
  for(const [carrier,members] of combGroups){
    if(members.length<=1)continue;
    const first=edgeLinkOf(members[0]!);
    if(!members.every(member=>diagramLinksEqual(edgeLinkOf(member),first)))combHeterogeneous.add(carrier);
  }
  let emittedLinkCount=0;
  const drawLegendRowsSvg=(
    rows:readonly {key:string;strokeStyle:any;arrowhead:any;emphasis:any;label:string;rowY:number;rowHeight:number}[],
    marks:readonly {kind:'proposed'|'folded-zone';label:string;rowY:number;rowHeight:number}[]|undefined,
    cfg:{padding:number;swatchWidth:number;swatchHeight:number;swatchGap:number;fontSize:number},
  )=>{
    const styleRows=rows.map(entry=>{
      const swatch=linkLegendSwatchGeometry(entry,input.metrics);
      const swatchY=entry.rowY+(entry.rowHeight-swatch.height)/2;
      const lineAttrs=[
        `data-legend-swatch="${escape(entry.key)}"`,
        `d="${swatch.linePath}"`,
        'fill="none"',
        `stroke="${escape(swatch.stroke)}"`,
        `stroke-width="${swatch.strokeWidth}"`,
        ...(worldStrokes?[]:['vector-effect="non-scaling-stroke"']),
        ...(swatch.dashArray===undefined?[]:[`stroke-dasharray="${escape(swatch.dashArray)}"`,`style="${connectorDashPaint(entry.strokeStyle)}"`]),
      ].join(' ');
      const arrow=swatch.arrowPath===undefined?'':`<path d="${swatch.arrowPath}" fill="${escape(swatch.arrowFill??swatch.stroke)}"${swatch.arrowStroke===undefined?'':` stroke="${escape(swatch.arrowStroke)}" stroke-width="${swatch.arrowStrokeWidth??1.5}"`}/>`;
      const textX=cfg.padding+cfg.swatchWidth+cfg.swatchGap;
      const textY=entry.rowY+entry.rowHeight/2+cfg.fontSize*0.35;
      return `<g data-legend-style="${escape(entry.key)}" data-edge-stroke="${escape(entry.strokeStyle)}" data-edge-arrowhead="${escape(entry.arrowhead)}" data-edge-emphasis="${escape(entry.emphasis)}"><g transform="translate(${cfg.padding} ${swatchY})"><path ${lineAttrs}/>${arrow}</g><text x="${textX}" y="${textY}" font-size="${cfg.fontSize}" fill="var(--st-component-diagramScene-labelText, #172033)">${escape(entry.label)}</text></g>`;
    }).join('');
    const markRows=(marks??[]).map(mark=>{
      const swatchY=mark.rowY+(mark.rowHeight-cfg.swatchHeight)/2;
      const icon=mark.kind==='proposed'
        ?'<rect x="10" y="1" width="24" height="14" rx="4" fill="none" stroke="var(--st-semantic-border-strong, #64748b)" stroke-width="1.5" stroke-dasharray="4 3"/>'
        :'<rect x="12" y="1" width="20" height="14" rx="3" fill="var(--st-semantic-surface-subtle, #f8fafc)" stroke="var(--st-semantic-border-strong, #64748b)" stroke-width="1.5"/><text x="22" y="12" text-anchor="middle" font-size="11" font-weight="700" fill="var(--st-component-diagramScene-labelText, #172033)">+</text>';
      const textX=cfg.padding+cfg.swatchWidth+cfg.swatchGap;
      const textY=mark.rowY+mark.rowHeight/2+cfg.fontSize*0.35;
      return `<g data-legend-mark="${escape(mark.kind)}"><g transform="translate(${cfg.padding} ${swatchY})">${icon}</g><text x="${textX}" y="${textY}" font-size="${cfg.fontSize}" fill="var(--st-component-diagramScene-labelText, #172033)">${escape(mark.label)}</text></g>`;
    }).join('');
    return styleRows+markRows;
  };
  const wrapLinkedNode=(node:SceneNodeModel,measure:CardLineMeasure,rawSvg:string):string=>{
    const nodeLink=resolvedLinks?.nodes.get(node.entity);
    if(nodeLink===undefined||rawSvg.length===0)return rawSvg;
    const archimateDec=isArchimateNode(input.document,node)?archimateNodeLinkDecoration(input.document,node,measure):undefined;
    const externalMark=nodeLink.external===true
      ?archimateDec?.externalMark??defaultExternalMarkPlacement(node.rect,node.kind==='zone'?'bottom-right':'top-right')
      :undefined;
    const wrapped=wrapSvgNodeWithLink(rawSvg,{
      link:nodeLink,
      rect:node.rect,
      ...(archimateDec?.focusRx===undefined?{}:{focusRx:archimateDec.focusRx}),
      ...(archimateDec?.focusCircle===undefined?{}:{focusCircle:archimateDec.focusCircle}),
      ...(externalMark===undefined?{}:{externalMark}),
      policy:resolvedLinks!.policy,
      entityId:node.entity,
    });
    if(wrapped!==rawSvg)emittedLinkCount+=1;
    return wrapped;
  };
  const drawNode=(node:SceneNodeModel)=>{
    const authoredLegendAttr=scene.r7Connectors&&node.presentation?.form==='legend'?' data-authored-legend=""':'';
    const measure=measureFor(node.collapsed);
    let rawSvg:string;
    if(node.kind==='erd'&&node.erd!==undefined)rawSvg=`<g data-scene-occurrence="${escape(node.occurrence)}"${authoredLegendAttr} transform="translate(${node.rect.x} ${node.rect.y})">${renderErdCardSvg(node.erd)}</g>`;
    else if(node.kind==='process'&&node.processBox!==undefined)rawSvg=`<g data-scene-occurrence="${escape(node.occurrence)}"${authoredLegendAttr} transform="translate(${node.rect.x} ${node.rect.y})">${renderProcessBoxSvg(node.processBox)}</g>`;
    else if(node.kind==='state'&&node.stateBox!==undefined)rawSvg=`<g data-scene-occurrence="${escape(node.occurrence)}"${authoredLegendAttr} transform="translate(${node.rect.x} ${node.rect.y})">${renderStateBoxSvg(node.stateBox)}</g>`;
    else if(isArchimateNode(input.document,node)){
      rawSvg=`<g data-scene-occurrence="${escape(node.occurrence)}"${authoredLegendAttr} transform="translate(${node.rect.x} ${node.rect.y})">${archimateNodeFragment(input.document,node,measure)}</g>`;
    }else{
      const props={entityId:node.entity,resolveGlyph:input.resolveGlyph??getDiagramGlyph};
      const hideLegendToggle=scene.r7Connectors&&node.presentation?.form==='legend';
      const projected=node.kind==='zone'?projectZoneProps(node.presentation,{...props,collapsed:node.collapsed,...(input.metrics?.containerPadding===undefined?{}:{containerPadding:input.metrics.containerPadding}),width:node.rect.width,height:node.rect.height,...(hideLegendToggle?{}:{toggleLabel:node.collapsed?'Expand':'Collapse'})}):projectCardProps(node.presentation,props);
      if(projected.kind==='label'){
        if(node.kind==='legend-key'&&node.swatch!==undefined){
          const swY=(node.rect.height-16)/2;
          rawSvg=`<g data-scene-occurrence="${escape(node.occurrence)}" transform="translate(${node.rect.x} ${node.rect.y})"><rect data-legend-key-swatch="" x="0" y="${swY}" width="24" height="16" rx="4" fill="${escape(node.swatch.fill)}" stroke="${escape(node.swatch.stroke)}" stroke-width="1"/><text x="32" y="${node.rect.height/2+7}" fill="var(--st-component-diagramCard-text, #172033)">${escape(node.text)}</text></g>`;
        }else{
          rawSvg=authoredLegendAttr?`<text data-scene-occurrence="${escape(node.occurrence)}"${authoredLegendAttr} x="${node.rect.x}" y="${node.rect.y+24}">${escape(node.text)}</text>`:`<text x="${node.rect.x}" y="${node.rect.y+24}">${escape(node.text)}</text>`;
        }
      }else{
        const toneOverrides={...(result.fit.narrowCards ? { completeText: true } : {}),...(node.tone===undefined?{}:{tone:node.tone}),...(node.tonePaint===undefined?{}:{tonePaint:node.tonePaint})};
        const rendered=projected.kind==='zone'?renderZoneSvg({...projected.props,...toneOverrides,autoSize:true},{measure}):renderCardSvg({...projected.props,...toneOverrides,autoSize:true,height:node.rect.height},measure);
        if(rendered.kind!=='rendered')throw new Error('Content must never refuse a component');
        const cl=node.combinedLegend;
        const combinedSvg=cl===undefined?'':`<g transform="translate(0 ${cl.topOffset-cl.rowGap})"><path d="M${cl.padding} 0.5H${node.rect.width-cl.padding}" stroke="var(--st-component-diagramScene-labelBorder, #cbd5e1)"/><g transform="translate(0 ${cl.rowGap})">${drawLegendRowsSvg(cl.entries,cl.entityMarks,{padding:cl.padding,swatchWidth:cl.swatchWidth,swatchHeight:cl.swatchHeight,swatchGap:cl.swatchGap,fontSize:cl.fontSize})}</g></g>`;
        rawSvg=`<g data-scene-occurrence="${escape(node.occurrence)}"${authoredLegendAttr} transform="translate(${node.rect.x} ${node.rect.y})">${rendered.svg}${combinedSvg}</g>`;
      }
    }
    return wrapLinkedNode(node,measure,rawSvg);
  };
  const frames=sceneNodesOnPlane(scene.nodes,'frame').map(drawNode).join('');
  const boxes=sceneNodesOnPlane(scene.nodes,'box').map(drawNode).join('');
  const willEmitEdgeLink=resolvedLinks!==undefined&&resolvedLinks.edges.size>0&&scene.edges.some(edge=>{
    if(edgeLinkOf(edge)===undefined)return false;
    const archimateEdge=archimateShafts.get(edge.occurrence);
    if(archimateEdge!==undefined&&archimateEdge.length===0)return false;
    if(edge.combCarrier!==undefined&&combHeterogeneous.has(edge.combCarrier)){
      const siblings=(combGroups.get(edge.combCarrier)??[]).filter(m=>m.occurrence!==edge.occurrence).map(m=>m.points);
      return combUniqueBranchPoints(edge.points,siblings)!==undefined;
    }
    return true;
  });
  const idPrefix=options.idPrefix!==undefined?svgIdPrefixOf(options.idPrefix):(emittedLinkCount>0||willEmitEdgeLink)?svgIdPrefixOf(input.document.documentId):'';
  const defaultMarkerId=idPrefix===''?'scene-arrow':`${idPrefix}-scene-arrow`;
  const connectorMaskId=idPrefix===''?'scene-connector-mask':`${idPrefix}-scene-connector-mask`;
  const markerIds=connectorMarkerIds(defaultMarkerId);
  const extraMarkers=extraConnectorMarkers(scene.edges,markerIds);
  const extraMarkerDefs=extraMarkers.map(marker=>{
    const strokeAttrs=marker.stroke===undefined?'':` stroke="${escape(marker.stroke)}" stroke-width="${marker.strokeWidth??1.5}"`;
    return `<marker id="${escape(marker.id)}" data-arrowhead-kind="${escape(marker.kind)}" data-arrowhead-emphasis="${escape(marker.emphasis)}" viewBox="${marker.viewBox}" refX="${marker.refX}" refY="${marker.refY}" markerUnits="${marker.markerUnits}" markerWidth="${marker.markerWidth}" markerHeight="${marker.markerHeight}" orient="${marker.orient}"><path d="${marker.path}" fill="${escape(marker.fill)}"${strokeAttrs}/></marker>`;
  }).join('');
  const wrapLinkedEdge=(edge:typeof scene.edges[number],rawEdgeSvg:string,hit:{readonly pathD?:string;readonly points?:string}):string=>{
    const edgeLink=edgeLinkOf(edge);
    if(edgeLink===undefined||rawEdgeSvg.length===0)return rawEdgeSvg;
    if(edge.combCarrier!==undefined&&combHeterogeneous.has(edge.combCarrier)){
      const siblings=(combGroups.get(edge.combCarrier)??[]).filter(m=>m.occurrence!==edge.occurrence).map(m=>m.points);
      const branch=combUniqueBranchPoints(edge.points,siblings);
      if(branch===undefined)return rawEdgeSvg;
      const branchHitD=connectorPath(branch,cornerRadius,0);
      const branchAnchor=wrapSvgEdgeWithLink('',{link:edgeLink,hitPathD:branchHitD,policy:resolvedLinks!.policy,...(edge.relation===undefined?{}:{relationId:edge.relation})});
      if(branchAnchor.length>0)emittedLinkCount+=1;
      return rawEdgeSvg+branchAnchor;
    }
    const wrapped=wrapSvgEdgeWithLink(rawEdgeSvg,{
      link:edgeLink,
      ...(hit.pathD===undefined?{}:{hitPathD:hit.pathD}),
      ...(hit.points===undefined?{}:{hitPoints:hit.points}),
      policy:resolvedLinks!.policy,
      ...(edge.relation===undefined?{}:{relationId:edge.relation}),
    });
    if(wrapped!==rawEdgeSvg)emittedLinkCount+=1;
    return wrapped;
  };
  const edges=scene.edges.map(edge=>{
    const archimateEdge=archimateShafts.get(edge.occurrence);
    if(archimateEdge!==undefined){
      const dMatch=/\bd="([^"]+)"/.exec(archimateEdge);
      return wrapLinkedEdge(edge,archimateEdge,dMatch?.[1]===undefined?{}:{pathD:dMatch[1]});
    }
    if(!edge.r7){
      const markerAttr=edge.markers===undefined?` marker-end="url(#${defaultMarkerId})"`:'';
      const pts=edge.points.map(p=>p.x+','+p.y).join(' ');
      const raw=`<polyline data-scene-edge="${escape(edge.occurrence)}" points="${pts}" fill="none" stroke="var(--st-component-diagramScene-edgeStroke, #64748b)" stroke-width="1.5" stroke-linejoin="round"${markerAttr}/>${edge.markers??''}`;
      return wrapLinkedEdge(edge,raw,{points:pts});
    }
    const emphasized=edge.emphasis==='emphasis';
    const stroke=emphasized?LINK_EMPHASIS_STROKE:restingInk;
    const strokeWidth=connectorStrokeWidth(edge,processMetrics);
    const dash=connectorDashArray(edge.strokeStyle);
    const markerRef=edge.head===undefined?connectorMarkerRef(edge,markerIds):undefined;
    const endTrim=edge.head?.pullbackWorld??0;
    const pathD=connectorPath(edge.points,cornerRadius,endTrim);
    const attrs=[
      `data-scene-edge="${escape(edge.occurrence)}"`,
      'data-connector-mode="r7"',
      `d="${pathD}"`,
      ...(edge.head===undefined?[]:[`data-edge-tip="${edge.head.tip.x},${edge.head.tip.y}"`,`data-edge-pullback="${edge.head.pullbackWorld}"`]),
      ...(edge.strokeStyle===undefined?[]:[`data-edge-stroke="${escape(edge.strokeStyle)}"`]),
      ...(edge.arrowhead===undefined?[]:[`data-edge-arrowhead="${escape(edge.arrowhead)}"`]),
      ...(edge.emphasis===undefined?[]:[`data-edge-emphasis="${escape(edge.emphasis)}"`]),
      'fill="none"',
      `stroke="${stroke}"`,
      `stroke-width="${strokeWidth}"`,
      ...(worldStrokes?[]:['vector-effect="non-scaling-stroke"']),
      'stroke-linejoin="round"',
      ...(dash===undefined?[]:[`stroke-dasharray="${dash}"`,`style="${connectorDashPaint(edge.strokeStyle)}"`]),
      ...(markerRef===undefined?[]:[`marker-end="${markerRef}"`]),
    ].join(' ');
    const headSvg=edge.head===undefined?'':`<path data-connector-part="head" data-head-for="${escape(edge.occurrence)}"${edge.emphasis===undefined?'':` data-edge-emphasis="${escape(edge.emphasis)}"`} d="${edge.head.path}" fill="${stroke}"/>`;
    const raw=`<path ${attrs}/>${headSvg}${edge.markers??''}`;
    return wrapLinkedEdge(edge,raw,{pathD});
  }).join('');
  // Expanded zone surfaces are opaque: they paint under the connectors, the boxes above them.
  // archimate@2 heads are one layer above every shaft: a shared fan paints its head once, over all its members.
  const archimateHeads=archimateHeadLayer(scene.edges,{radius:cornerRadius,ink:restingInk});
  // The connector layer is masked over the footer text the frames paint themselves.
  // The F3 west shift moves the mask with the paint (userSpaceOnUse follows
  // the translated group below).
  const mask=sceneConnectorMask(scene);
  const shiftedMask=mask===undefined||westShift===0?mask:{region:{...mask.region,x:mask.region.x+westShift},cutouts:mask.cutouts.map(cutout=>({...cutout,x:cutout.x+westShift}))};
  const box4=(r:{x:number;y:number;width:number;height:number})=>`x="${r.x}" y="${r.y}" width="${r.width}" height="${r.height}"`;
  const maskDef=shiftedMask===undefined?'':`<mask id="${connectorMaskId}" maskUnits="userSpaceOnUse" ${box4(shiftedMask.region)}><rect ${box4(shiftedMask.region)} fill="#fff"/>${shiftedMask.cutouts.map(cutout=>`<rect data-scene-cutout="" ${box4(cutout)} fill="#000"/>`).join('')}</mask>`;
  const connectors=`<g data-scene-connectors=""${mask===undefined?'':` mask="url(#${connectorMaskId})"`}>${edges}${archimateHeads}</g>`;
  const edgeByOccurrence=new Map(scene.edges.map(edge=>[String(edge.occurrence),edge]));
  const labels=scene.labels.map(label=>{
    const b=label.box;
    // DESIGN-r2 §8.1: an ERD pill is planned, not measured here: 12-unit text on a 16-unit
    // line, 4-unit vertical padding, corner radius half the height, no leader.
    if(label.erdPill===true){
      const lines=label.lines.map((line,i)=>`<text x="${b.width/2}" y="${4+16*i+11.5}" text-anchor="middle">${escape(line)}</text>`).join('');
      return `<g data-scene-label="${escape(label.occurrence)}" data-erd-pill="" transform="translate(${b.x} ${b.y})" font-size="12" fill="var(--st-component-diagramScene-labelText, #172033)"><rect width="${b.width}" height="${b.height}" rx="${b.height/2}" fill="var(--st-component-diagramScene-labelSurface, #ffffff)" stroke="var(--st-component-diagramScene-labelBorder, #cbd5e1)"/>${lines}</g>`;
    }
    const labelLineHeight=Math.round(22*(edgeLabelSize/DEFAULT_EDGE_LABEL_SIZE));
    const firstBaseline=Math.round(edgeLabelSize);
    let text='';
    if(label.bundle){
      text=`<text x="${b.width/2}" y="${labelLineHeight}" text-anchor="middle">${escape(label.bundle.header)}</text>`;
      label.bundle.groups.forEach((group,index)=>{
        text+=`<g data-bundle-relation="${index}"><path d="M0 ${group.top}H${b.width}" stroke="var(--st-component-diagramScene-labelBorder, #cbd5e1)"/><text x="5" y="${group.top+labelLineHeight}">•</text>`;
        group.lines.forEach((line,i)=>{text+=`<text x="22" y="${group.top+labelLineHeight+i*labelLineHeight}">${escape(line)}</text>`;});text+='</g>';
      });
    }else label.lines.forEach((line,i)=>{text+=`<text x="${b.width/2}" y="${firstBaseline+i*labelLineHeight}" text-anchor="middle">${escape(line)}</text>`;});
    const leader=label.leader===undefined?'':(scene.r7Connectors&&!label.erd
      ?`<path data-scene-leader="${escape(label.occurrence)}" data-connector-mode="r7" d="${connectorPath(label.leader,cornerRadius)}" fill="none" stroke="${restingInk}" stroke-width="${linkStrokeWidth}"${worldStrokes?'':' vector-effect="non-scaling-stroke"'} stroke-linejoin="round"/>`
      :`<polyline points="${label.leader.map(p=>p.x+','+p.y).join(' ')}" fill="none" stroke="var(--st-component-diagramScene-edgeStroke, #64748b)"/>`);
    // RC5 (pill half): an ERD role label is an r7 pill like every other
    // relationship label — one line box, half-height corner radius — instead of
    // a bare rectangle that reads as a second card. The r7 label contract keeps
    // its own pill rule on the scenes that opt in.
    const isPill = (isProcess || (scene.r7Connectors && (scene.r7LabelContract || label.erd === true))) && !label.bundle;
    const pillRx = isPill ? ` rx="${b.height / 2}"` : "";
    // Owner r4: a link label's pill border takes the stroke width and ink of
    // its own link, in world units (no vector-effect), whatever the paint
    // zoom or label treatment produced the box. Bundle and ERD role labels
    // keep the neutral label border.
    const linkedEdge = label.bundle === undefined && label.erd !== true ? edgeByOccurrence.get(String(label.occurrence)) : undefined;
    const pillStroke = linkedEdge === undefined ? undefined : linkedEdge.r7
      ? { color: linkedEdge.emphasis === "emphasis" ? LINK_EMPHASIS_STROKE : restingInk, width: connectorStrokeWidth(linkedEdge, processMetrics) }
      : { color: "var(--st-component-diagramScene-edgeStroke, #64748b)", width: 1.5 };
    const rectStroke = pillStroke === undefined
      ? ` stroke="var(--st-component-diagramScene-labelBorder, #cbd5e1)"`
      : ` stroke="${pillStroke.color}" stroke-width="${pillStroke.width}"`;
    return leader+`<g data-scene-label="${escape(label.occurrence)}" transform="translate(${b.x} ${b.y})" font-size="${edgeLabelSize}" fill="var(--st-component-diagramScene-labelText, #172033)"><rect width="${b.width}" height="${b.height}"${pillRx} fill="var(--st-component-diagramScene-labelSurface, #ffffff)"${rectStroke}/>${text}</g>`;
  }).join('');
  const defaultMarker=scene.r7Connectors
    ?`<marker id="${defaultMarkerId}" viewBox="0 0 10 10" refX="9" refY="5" markerUnits="userSpaceOnUse" markerWidth="10.5" markerHeight="10.5" orient="auto-start-reverse"><path d="M0 0L10 5L0 10Z" fill="${restingInk}"/></marker>`
    :`<marker id="${defaultMarkerId}" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0L10 5L0 10Z" fill="var(--st-component-diagramScene-edgeStroke, #64748b)"/></marker>`;
  const legend=(()=>{
    const l=scene.linkLegend;
    if(l!==undefined){
      const r=l.rect;
      const ruleY=l.padding+l.headerHeight-0.5;
      const titleY=l.padding+l.headerHeight/2+l.fontSize*0.35;
      const rows=drawLegendRowsSvg(l.entries,l.entityMarks,l);
      return `<g data-scene-legend="" data-legend-anchor="${escape(l.anchor)}" transform="translate(${r.x} ${r.y})"><rect width="${r.width}" height="${r.height}" rx="${LINK_LEGEND_CORNER_RADIUS}" fill="var(--st-component-diagramScene-labelSurface, #ffffff)" stroke="var(--st-component-diagramScene-labelBorder, #cbd5e1)" stroke-width="1.5"/><text x="${l.padding}" y="${titleY}" font-size="${l.fontSize}" font-weight="700" fill="var(--st-component-diagramScene-labelText, #172033)">${escape(l.title)}</text><path d="M${l.padding} ${ruleY}H${r.width-l.padding}" stroke="var(--st-component-diagramScene-labelBorder, #cbd5e1)"/>${rows}</g>`;
    }
    const p=(scene as { processLegend?: { title: string; rect: { x: number; y: number; width: number; height: number }; anchor: string; entries: readonly { category: string; label: string; fill: string; stroke: string; rowY: number; rowHeight: number }[]; padding: number; headerHeight: number; rowHeight: number; rowGap: number; swatchWidth: number; swatchHeight: number; swatchGap: number; fontSize: number } }).processLegend;
    if(p===undefined)return '';
    const r=p.rect;
    const ruleY=p.padding+p.headerHeight-0.5;
    const titleY=p.padding+p.headerHeight/2+p.fontSize*0.35;
    const rows=p.entries.map((entry)=>{
      const swatchY=entry.rowY+(entry.rowHeight-p.swatchHeight)/2;
      const textX=p.padding+p.swatchWidth+p.swatchGap;
      const textY=entry.rowY+entry.rowHeight/2+p.fontSize*0.35;
      return `<g data-process-role="${escape(entry.category)}"><rect x="${p.padding}" y="${swatchY}" width="${p.swatchWidth}" height="${p.swatchHeight}" rx="4" fill="${escape(entry.fill)}" stroke="${escape(entry.stroke)}" stroke-width="1.5"/><text x="${textX}" y="${textY}" font-size="${p.fontSize}" fill="var(--st-component-diagramScene-labelText, #172033)">${escape(entry.label)}</text></g>`;
    }).join('');
    return `<g data-scene-legend="" data-legend-anchor="${escape(p.anchor)}" data-process-legend="" transform="translate(${r.x} ${r.y})"><rect width="${r.width}" height="${r.height}" rx="${LINK_LEGEND_CORNER_RADIUS}" fill="var(--st-component-diagramScene-labelSurface, #ffffff)" stroke="var(--st-component-diagramScene-labelBorder, #cbd5e1)" stroke-width="1.5"/><text x="${p.padding}" y="${titleY}" font-size="${p.fontSize}" font-weight="700" fill="var(--st-component-diagramScene-labelText, #172033)">${escape(p.title)}</text><path d="M${p.padding} ${ruleY}H${r.width-p.padding}" stroke="var(--st-component-diagramScene-labelBorder, #cbd5e1)"/>${rows}</g>`;
  })();
  // Defect B scroll frame: a scene the readability floor cannot fit (fit pans)
  // keeps its native width inside the horizontally scrolling viewport instead
  // of being CSS-shrunk a second time (`dossier-page.css` drops `max-width`
  // for `data-pans`). `Tout voir` stays the opt-in whole-scene fit.
  // The F3 west shift wraps the paint so the translated content and the
  // viewBox origin agree; metadata attributes keep world coordinates.
  const paintInner=`${frames}${connectors}${boxes}${labels}${legend}`;
  // An ERD scene is the only family whose standalone document needs the ERD
  // paint tokens: every other family keeps its exact bytes, and the committed
  // references in tests/layout/__references__ prove it.
  const erdPaint=scene.nodes.some(node=>node.kind==="erd");
  const erdStyleTokens="--st-semantic-surface-default:#ffffff;--st-component-diagramErd-fontFamily:var(--st-font-sans,Inter,system-ui,sans-serif);--st-component-diagramErd-fontSize:18px;--st-component-diagramErd-titleFontSize:24px;--st-component-diagramErd-lineHeight:24px;--st-component-diagramErd-strokeWidth:1.5px";
  const hasLinks=emittedLinkCount>0;
  const rootRole=hasLinks?'group':'img';
  const linkFocusStyle=hasLinks?DIAGRAM_LINK_FOCUS_CSS:'';
  const paint=westShift>0?`<g transform="translate(${westShift} 0)">${paintInner}</g>`:paintInner;
  const svg=`<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewX} ${box.y-2} ${box.width+4} ${box.height+4}" width="${(box.width+4)*fit.zoom}" height="${(box.height+4)*fit.zoom}" data-viewport-width="${viewportWidth}" data-display-scale="${fit.zoom}"${fit.pans?' data-pans="true"':''} role="${rootRole}" aria-label="${escape(options.title??input.document.documentId)}" font-family="Inter, system-ui, sans-serif"><title>${escape(options.title??input.document.documentId)}</title><style>${scene.r7Connectors ? `@font-face{font-family:Inter;src:local('Inter');font-weight:100 900}svg:root{--st-font-sans:Inter,system-ui,sans-serif;--st-semantic-surface-raised:#fff;--st-semantic-surface-subtle:#f8fafc;--st-component-diagramZone-surface1:#fff;--st-component-diagramZone-surface2:#e9ebed;--st-semantic-text-primary:#172033;--st-semantic-text-secondary:#475569;--st-semantic-border-strong:#64748b;--st-semantic-border-subtle:#cbd5e1;--st-semantic-border-interactive:#2563eb;--st-semantic-feedback-info:#2563eb;--st-component-diagramScene-edgeStroke:#64748b;--st-component-diagramScene-linkStroke:${LINK_STROKE_FALLBACK};--st-component-diagramScene-linkStrokeWidth:3.5px;--st-component-diagramScene-linkRelatedStrokeWidth:3.5px;--st-component-diagramScene-linkPrimaryStrokeWidth:3.5px;--st-component-diagramScene-linkEmphasisStroke:${LINK_EMPHASIS_STROKE_FALLBACK};--st-component-diagramScene-linkEmphasisStrokeWidth:5px;--st-component-diagramScene-linkDashDashed:8 6;--st-component-diagramScene-linkDashDotted:2 5;--st-component-diagramScene-edgeCornerRadius:16px;--st-component-diagramScene-edgeLabelSize:18px;${diagramToneCssDefaults()}}` : `@font-face{font-family:Inter;src:local('Inter');font-weight:100 900}svg:root{--st-font-sans:Inter,system-ui,sans-serif;--st-semantic-surface-raised:#fff;--st-semantic-surface-subtle:#f8fafc;--st-component-diagramZone-surface1:#fff;--st-component-diagramZone-surface2:#e9ebed;--st-semantic-text-primary:#172033;--st-semantic-text-secondary:#475569;--st-semantic-border-strong:#64748b;--st-semantic-border-subtle:#cbd5e1;--st-semantic-feedback-info:#2563eb${erdPaint?";"+erdStyleTokens:""}}`}${linkFocusStyle}</style><defs>${defaultMarker}${extraMarkerDefs}${maskDef}</defs>${paint}</svg>`;
  return {svg,result,scene};
}
