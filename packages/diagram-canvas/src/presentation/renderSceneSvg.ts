import { supportsAuthoredGeometry } from "../layout/authoredSupport.js";
import { architectureLinks } from '../r7Mode.js';
import { getProfilePainter } from './profilePainters.js';
/** Standalone server-side SVG, consuming exactly the scene model used by the framework hosts. */
import { diagramToneCssDefaults } from './categoryTone.js';
import {
  sceneConnectorPaint,
  sceneStrokeMetrics,
  EDGE_STROKE,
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
  sceneBridges,
  sceneConnectorMask,
  sceneFit,
  sceneNodesOnPlane,
  type SceneLayoutInput,
  type SceneNodeModel,
} from './diagramSceneModel.js';
import { PHONE_MAX_WIDTH } from '../layout/types.js';
import { cardLineMeasurer, cardMeasureFromLines, defaultCardMeasure, sceneCardMeasure, projectCardProps, projectZoneProps, type CardLineMeasure, type CardLayout, type ZoneLayout } from './diagramCardModel.js';
import { renderCardSvg, toggleStyle } from './renderCardSvg.js';
import { ARCHIMATE_MAX_DISPLAY_SCALE, ARCHIMATE_MIN_READABLE_SCALE, isArchimateDocument, isArchimateNode, withArchimateMetrics } from '../layout/archimateGeometry.js';
import { renderZoneSvg } from './renderZoneSvg.js';
import { getDiagramGlyph } from './registry.js';
const escape = (text:string) => text.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
/**
 * PR-518: minimum world-unit margin every painted route point keeps inside
 * the viewBox of an archimate@2 phone restack (fit.archimatePhone). Outer
 * side lanes paint inter-zone routes outside the zone column; without
 * clearance a lane can fall outside the viewBox and be clipped by the SVG
 * overflow (multi-card at 360 px painted a segment 13 units left of the
 * origin). The viewBox is extended side by side, only as far as needed, so
 * every painted route point keeps this margin; sides that already clear it
 * keep the origin/main viewBox. Wide views pass 0 and stay byte-identical.
 */
export const ROUTE_VIEWBOX_MARGIN = 10;
export function renderSceneSvg(rawInput: SceneLayoutInput, options: {
  measure?: CardLineMeasure;
  title?: string;
  fitToWindow?: boolean;
  windowHeight?: number;
  /** Inspect the exact component geometry used for the nested SVG. */
  onComponentLayout?: (node: SceneNodeModel, layout: CardLayout | ZoneLayout) => void;
} = {}) {
  const archimateMetrics=withArchimateMetrics(rawInput.document,rawInput.metrics);
  const input:SceneLayoutInput=archimateMetrics===undefined?rawInput:{...rawInput,metrics:archimateMetrics};
  const fallback=sceneCardMeasure(defaultCardMeasure);
  const measureFor=(folded:boolean):CardLineMeasure=>options.measure??(input.measureLines===undefined?fallback:cardMeasureFromLines(input.measureLines,folded));
  const measure=measureFor(false);
  const measuredInput={...input,measureLines:options.measure===undefined?input.measureLines??cardLineMeasurer(measure):cardLineMeasurer(measure)};
  const result=layoutScene(measuredInput);
  if(result.status!=='laid-out') throw new Error('Scene refused: '+JSON.stringify(result.refusals));
  const viewportWidth=input.targetWidth??1440;
  const architecture = architectureLinks(input.document, input.view, input.hints, input.presentation, input.legacyConnectors);
  const viewport={architecture,viewWidth:viewportWidth,windowHeight:options.windowHeight??900,fitToWindow:options.fitToWindow??false,...(isArchimateDocument(input.document)?{maxDisplayScale:ARCHIMATE_MAX_DISPLAY_SCALE,minReadableScale:ARCHIMATE_MIN_READABLE_SCALE}:{}),...(result.fit.narrowCards?{portrait:true,...(input.minReadableScale===undefined||isArchimateDocument(input.document)?{}:{minReadableScale:input.minReadableScale})}:{})};
  // sequence@1 paints its own time-space matrix: lifelines, message rows,
  // activations and frames are geometry, not routed connectors.
  if(input.document.profileRefs.length===1&&input.document.profileRefs[0]==='sequence@1'){
    // Same resolved measurer the layout used, so a wrapped header or label
    // never disagrees with the box the layout sized from it.
    const sequencePainter=getProfilePainter('sequence');
    const lines=measuredInput.measureLines;
    const geometry=sequencePainter.sequenceGeometry(input.document,lines===undefined?undefined:(request)=>({width:lines(request).width}));
    const svg=sequencePainter.renderSequenceSvg(input.document,geometry);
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
  // Include the SVG's two-unit inset on each side when fitting fixed phone
  // cards. Fitting the unpadded frame can put the SVG past the column edge.
  const svgBox = { ...box, width: box.width + 4, height: box.height + 4 };
  const bounds = scene.nodes.some(node => node.presentation?.fixedComponent) ? svgBox : box;
  const fit=sceneFit({bounds,...resolvedViewport,...(isProcess&&!viewport.fitToWindow?{viewHeight:Math.max(1,box.height+16)}:{})});
  // Defect A F3: below the phone width, shift the painted scene so its
  // western edge sits at x=0 (viewBox xmin = -2) instead of dragging the
  // viewBox origin negative. Wide keeps the authored coordinates.
  // PR-518: an archimate@2 phone restack paints inter-zone routes on outer
  // side lanes that the node bounds do not cover (the 360 px multi-card lane
  // used to paint 13 units outside the viewBox). The viewBox keeps tracking
  // the painted (post-shift) frame exactly as origin/main does, and is then
  // extended side by side, only as far as needed, so every painted route
  // point keeps ROUTE_VIEWBOX_MARGIN world units of margin. Sides that
  // already clear the margin keep the origin/main viewBox; wide views pass 0
  // and stay byte-identical to origin/main.
  const routeViewBoxMargin = result.fit.archimatePhone === true ? ROUTE_VIEWBOX_MARGIN : 0;
  const westShift=viewportWidth<=PHONE_MAX_WIDTH&&box.x<0?-box.x:0;
  const frameX=box.x+westShift-2;
  const frameY=box.y-2;
  let padWest=0,padEast=0,padNorth=0,padSouth=0;
  if (routeViewBoxMargin>0) {
    let minX=Infinity,maxX=-Infinity,minY=Infinity,maxY=-Infinity;
    for (const edge of scene.edges) {
      if (edge.points.length<2) continue;
      for (const p of edge.points) {
        const px=p.x+westShift;
        if (px<minX) minX=px;
        if (px>maxX) maxX=px;
        if (p.y<minY) minY=p.y;
        if (p.y>maxY) maxY=p.y;
      }
    }
    if (minX<Infinity) {
      padWest=Math.max(0,routeViewBoxMargin-(minX-frameX));
      padEast=Math.max(0,routeViewBoxMargin-(frameX+svgBox.width-maxX));
      padNorth=Math.max(0,routeViewBoxMargin-(minY-frameY));
      padSouth=Math.max(0,routeViewBoxMargin-(frameY+svgBox.height-maxY));
    }
  }
  const viewX=frameX-padWest;
  const viewY=frameY-padNorth;
  const viewWidth=svgBox.width+padWest+padEast;
  const viewHeight=svgBox.height+padNorth+padSouth;
  // Defect B: r7 shafts, leaders and legend swatches are world-unit geometry
  // (no vector-effect), so the validated ratio holds at every zoom. v1 and
  // flow scenes keep their pinned paint (REQ-R7-28).
  const worldStrokes=scene.r7Connectors&&!isProcess;
  const cornerRadius=input.metrics?.edgeCornerRadius??DEFAULT_EDGE_CORNER_RADIUS;
  const linkStrokeWidth=input.metrics?.linkStrokeWidth??(isProcess?2.5:DEFAULT_LINK_STROKE_WIDTH);
  const strokeMetrics=sceneStrokeMetrics(isProcess,input.metrics);
  const restingInk=isProcess?EDGE_STROKE:LINK_STROKE;
  const edgeLabelSize=scene.overviewEdgeLabelSize??(scene.r7Connectors ? input.metrics?.edgeLabelSize : undefined)??(isProcess ? 12 : DEFAULT_EDGE_LABEL_SIZE);
  const markerIds=connectorMarkerIds('scene-arrow');
  const extraMarkers=extraConnectorMarkers(scene.edges,markerIds);
  const extraMarkerDefs=extraMarkers.map(marker=>{
    const strokeAttrs=marker.stroke===undefined?'':` stroke="${escape(marker.stroke)}" stroke-width="${marker.strokeWidth??1.5}"`;
    return `<marker id="${escape(marker.id)}" data-arrowhead-kind="${escape(marker.kind)}" data-arrowhead-emphasis="${escape(marker.emphasis)}" viewBox="${marker.viewBox}" refX="${marker.refX}" refY="${marker.refY}" markerUnits="${marker.markerUnits}" markerWidth="${marker.markerWidth}" markerHeight="${marker.markerHeight}" orient="${marker.orient}"><path d="${marker.path}" fill="${escape(marker.fill)}"${strokeAttrs}/></marker>`;
  }).join('');
  const hasArchimateEdges=scene.edges.some(edge=>edge.archimate!==undefined);
  const bridges=architecture||hasArchimateEdges?sceneBridges(scene,input.linkBridges,cornerRadius):undefined;
  const archimateShafts=hasArchimateEdges?getProfilePainter('archimate').archimateEdgeFragments(scene.edges,{radius:cornerRadius,ink:restingInk,bridges:bridges?.options}):new Map<string,string>();
  const edges=scene.edges.map(edge=>{
    const archimateEdge=archimateShafts.get(edge.occurrence);
    if(archimateEdge!==undefined)return archimateEdge;
    const {stroke,width:strokeWidth,nonScaling}=sceneConnectorPaint(edge,isProcess,strokeMetrics);
    if(!edge.r7){
      const markerAttr=edge.markers===undefined?' marker-end="url(#scene-arrow)"':'';
      return `<polyline data-scene-edge="${escape(edge.occurrence)}" points="${edge.points.map(p=>p.x+','+p.y).join(' ')}" fill="none" stroke="${stroke}" stroke-width="${strokeWidth}" stroke-linejoin="round"${markerAttr}/>${edge.markers??''}`;
    }
    const dash=connectorDashArray(edge.strokeStyle);
    const markerRef=edge.head===undefined?connectorMarkerRef(edge,markerIds):undefined;
    const endTrim=edge.head?.pullbackWorld??0;
    const attrs=[
      `data-scene-edge="${escape(edge.occurrence)}"`,
      'data-connector-mode="r7"',
      `d="${bridges?.paths.get(edge.occurrence)??connectorPath(edge.points,cornerRadius,endTrim)}"`,
      ...(edge.head===undefined?[]:[`data-edge-tip="${edge.head.tip.x},${edge.head.tip.y}"`,`data-edge-pullback="${edge.head.pullbackWorld}"`]),
      ...(edge.strokeStyle===undefined?[]:[`data-edge-stroke="${escape(edge.strokeStyle)}"`]),
      ...(edge.arrowhead===undefined?[]:[`data-edge-arrowhead="${escape(edge.arrowhead)}"`]),
      ...(edge.emphasis===undefined?[]:[`data-edge-emphasis="${escape(edge.emphasis)}"`]),
      'fill="none"',
      `stroke="${stroke}"`,
      `stroke-width="${strokeWidth}"`,
      ...(nonScaling?['vector-effect="non-scaling-stroke"']:[]),
      'stroke-linejoin="round"',
      ...(dash===undefined?[]:[`stroke-dasharray="${dash}"`,`style="${connectorDashPaint(edge.strokeStyle)}"`]),
      ...(markerRef===undefined?[]:[`marker-end="${markerRef}"`]),
    ].join(' ');
    const headSvg=edge.head===undefined?'':`<path data-connector-part="head" data-head-for="${escape(edge.occurrence)}"${edge.emphasis===undefined?'':` data-edge-emphasis="${escape(edge.emphasis)}"`} d="${edge.head.path}" fill="${stroke}"/>`;
    return `<path ${attrs}/>${headSvg}${edge.markers??''}`;
  }).join('');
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
  const drawNode=(node:SceneNodeModel)=>{
    const authoredLegendAttr=scene.r7Connectors&&node.presentation?.form==='legend'?' data-authored-legend=""':'';
    const measure=measureFor(node.collapsed);
    if(node.kind==='erd'&&node.erd!==undefined)return `<g data-scene-occurrence="${escape(node.occurrence)}"${authoredLegendAttr} transform="translate(${node.rect.x} ${node.rect.y})">${getProfilePainter('erd').renderErdCardSvg(node.erd)}</g>`;
    if(node.kind==='process'&&node.processBox!==undefined)return `<g data-scene-occurrence="${escape(node.occurrence)}"${authoredLegendAttr} transform="translate(${node.rect.x} ${node.rect.y})">${getProfilePainter('process').renderProcessBoxSvg(node.processBox)}</g>`;
    if(node.kind==='state'&&node.stateBox!==undefined)return `<g data-scene-occurrence="${escape(node.occurrence)}"${authoredLegendAttr} transform="translate(${node.rect.x} ${node.rect.y})">${getProfilePainter('state').renderStateBoxSvg(node.stateBox)}</g>`;
    if(isArchimateNode(input.document,node)){
      return `<g data-scene-occurrence="${escape(node.occurrence)}"${authoredLegendAttr} transform="translate(${node.rect.x} ${node.rect.y})">${getProfilePainter('archimate').archimateNodeFragment(input.document,node,measure,result.fit.archimatePhone===true?{phoneInset:true}:{})}</g>`;
    }
    const props={entityId:node.entity,resolveGlyph:input.resolveGlyph??getDiagramGlyph};
    const hideLegendToggle=scene.r7Connectors&&node.presentation?.form==='legend';
    const projected=node.kind==='zone'?projectZoneProps(node.presentation,{...props,collapsed:node.collapsed,...(input.metrics?.containerPadding===undefined?{}:{containerPadding:input.metrics.containerPadding}),width:node.rect.width,height:node.rect.height,...(hideLegendToggle?{}:{toggleLabel:node.collapsed?'Expand':'Collapse'})}):projectCardProps(node.presentation,props);
    if(projected.kind==='label'){
      if(node.kind==='legend-key'&&node.swatch!==undefined){
        const swY=(node.rect.height-16)/2;
        return `<g data-scene-occurrence="${escape(node.occurrence)}" transform="translate(${node.rect.x} ${node.rect.y})"><rect data-legend-key-swatch="" x="0" y="${swY}" width="24" height="16" rx="4" fill="${escape(node.swatch.fill)}" stroke="${escape(node.swatch.stroke)}" stroke-width="1"/><text x="32" y="${node.rect.height/2+7}" fill="var(--st-component-diagramCard-text, #172033)">${escape(node.text)}</text></g>`;
      }
      return authoredLegendAttr?`<text data-scene-occurrence="${escape(node.occurrence)}"${authoredLegendAttr} x="${node.rect.x}" y="${node.rect.y+24}">${escape(node.text)}</text>`:`<text x="${node.rect.x}" y="${node.rect.y+24}">${escape(node.text)}</text>`;
    }
    const toneOverrides={...(result.fit.narrowCards && !architecture && input.compactPortrait !== true ? { completeText: true } : {}),...(node.tone===undefined?{}:{tone:node.tone}),...(node.tonePaint===undefined?{}:{tonePaint:node.tonePaint})};
    const cardFoldOverrides=input.foldableCards===true&&projected.kind==='card'?{toggle:{collapsed:node.collapsed,label:node.collapsed?'Expand':'Collapse'},...(node.collapsed?{collapsed:true}:{})}:{};
    const fixed = supportsAuthoredGeometry && input.authoredGeometry;
    const rendered=projected.kind==='zone'?renderZoneSvg({...projected.props,...toneOverrides,autoSize:!fixed},{measure,sceneStyles:true}):renderCardSvg({...projected.props,...toneOverrides,...cardFoldOverrides,autoSize:true,...(fixed?{fixedSize:node.rect}:{}),height:node.rect.height},measure);
    if(rendered.kind!=='rendered')throw new Error('Content must never refuse a component');
    options.onComponentLayout?.(node,rendered.layout);
    const cl=node.combinedLegend;
    const combinedSvg=cl===undefined?'':`<g transform="translate(0 ${cl.topOffset-cl.rowGap})"><path d="M${cl.padding} 0.5H${node.rect.width-cl.padding}" stroke="var(--st-component-diagramScene-labelBorder, #cbd5e1)"/><g transform="translate(0 ${cl.rowGap})">${drawLegendRowsSvg(cl.entries,cl.entityMarks,{padding:cl.padding,swatchWidth:cl.swatchWidth,swatchHeight:cl.swatchHeight,swatchGap:cl.swatchGap,fontSize:cl.fontSize})}</g></g>`;
    return `<g data-scene-occurrence="${escape(node.occurrence)}"${authoredLegendAttr} transform="translate(${node.rect.x} ${node.rect.y})">${rendered.svg}${combinedSvg}</g>`;
  };
  // Expanded zone surfaces are opaque: they paint under the connectors, the boxes above them.
  // archimate@2 heads are one layer above every shaft: a shared fan paints its head once, over all its members.
  const archimateHeads=hasArchimateEdges?getProfilePainter('archimate').archimateHeadLayer(scene.edges,{radius:cornerRadius,ink:restingInk}):'';
  // The connector layer is masked over the footer text the frames paint themselves.
  // The parent group translates the entire mask with the paint. Its
  // cutouts stay in connector coordinates, including on a panned phone.
  const mask=sceneConnectorMask(scene);
  const box4=(r:{x:number;y:number;width:number;height:number})=>`x="${r.x}" y="${r.y}" width="${r.width}" height="${r.height}"`;
  const maskDef=mask===undefined?'':`<mask id="scene-connector-mask" maskUnits="userSpaceOnUse" ${box4(mask.region)}><rect ${box4(mask.region)} fill="#fff"/>${mask.cutouts.map(cutout=>`<rect data-scene-cutout="" ${box4(cutout)} fill="#000"/>`).join('')}</mask>`;
  const connectors=`<g data-scene-connectors=""${mask===undefined?'':' mask="url(#scene-connector-mask)"'}>${edges}${archimateHeads}</g>`;
  const frames=sceneNodesOnPlane(scene.nodes,'frame').map(drawNode).join('');
  const boxes=sceneNodesOnPlane(scene.nodes,'box').map(drawNode).join('');
  const labels=scene.labels.map(label=>{
    const b=label.box;
    const surface=label.pill?.surface ?? "var(--st-component-diagramScene-labelSurface, #ffffff)";
    const ink=label.pill?.text ?? "var(--st-component-diagramScene-labelText, #172033)";
    const border=label.pill === undefined
      ? 'stroke="var(--st-component-diagramScene-labelBorder, #cbd5e1)"'
      : `stroke="${label.pill.stroke}" stroke-width="${label.pill.width}"${label.pill.nonScaling?' vector-effect="non-scaling-stroke"':''}`;
    // DESIGN-r2 §8.1: an ERD pill is planned, not measured here: 12-unit text on a 16-unit
    // line, 4-unit vertical padding, corner radius half the height, no leader.
    const labelSize=label.erdPill ? 12 : edgeLabelSize;
    const labelLineHeight=label.erdPill ? 16 : Math.round(22*(edgeLabelSize/DEFAULT_EDGE_LABEL_SIZE));
    const firstBaseline=label.erdPill ? 15.5 : Math.round(edgeLabelSize + (architecture && label.pill ? 2 * edgeLabelSize / DEFAULT_EDGE_LABEL_SIZE : 0));
    let text='';
    if(label.bundle){
      text=`<text x="${b.width/2}" y="${labelLineHeight}" text-anchor="middle">${escape(label.bundle.header)}</text>`;
      label.bundle.groups.forEach((group,index)=>{
        text+=`<g data-bundle-relation="${index}"><path d="M0 ${group.top}H${b.width}" stroke="var(--st-component-diagramScene-labelBorder, #cbd5e1)"/><text x="5" y="${group.top+labelLineHeight}">•</text>`;
        group.lines.forEach((line,i)=>{text+=`<text x="22" y="${group.top+labelLineHeight+i*labelLineHeight}">${escape(line)}</text>`;});text+='</g>';
      });
    }else label.lines.forEach((line,i)=>{text+=`<text x="${b.width/2}" y="${firstBaseline+i*labelLineHeight}" text-anchor="middle">${escape(line)}</text>`;});
    const leader=label.erdPill||label.leader===undefined?'':(scene.r7Connectors&&!label.erd
      ?`<path data-scene-leader="${escape(label.occurrence)}" data-connector-mode="r7" d="${connectorPath(label.leader,cornerRadius)}" fill="none" stroke="${restingInk}" stroke-width="${linkStrokeWidth}"${worldStrokes?'':' vector-effect="non-scaling-stroke"'} stroke-linejoin="round"/>`
      :`<polyline points="${label.leader.map(p=>p.x+','+p.y).join(' ')}" fill="none" stroke="var(--st-component-diagramScene-edgeStroke, #64748b)"/>`);
    const pillRx = label.pill ? ` rx="${architecture && !label.erdPill && label.lines.length > 1 ? 10 : b.height / 2}"` : "";
    return leader+`<g data-scene-label="${escape(label.occurrence)}"${label.erdPill?' data-erd-pill=""':''} transform="translate(${b.x} ${b.y})" font-size="${labelSize}" fill="${ink}"><rect width="${b.width}" height="${b.height}"${pillRx} fill="${surface}" ${border}/>${text}</g>`;
  }).join('');
  const defaultMarker=scene.r7Connectors
    ?`<marker id="scene-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerUnits="userSpaceOnUse" markerWidth="10.5" markerHeight="10.5" orient="auto-start-reverse"><path d="M0 0L10 5L0 10Z" fill="${restingInk}"/></marker>`
    :'<marker id="scene-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0L10 5L0 10Z" fill="var(--st-component-diagramScene-edgeStroke, #64748b)"/></marker>';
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
  const erdStyleTokens="--st-semantic-surface-default:#ffffff;--st-semantic-border-interactive:currentColor;--st-component-diagramErd-fontFamily:var(--st-font-sans,Inter,system-ui,sans-serif);--st-component-diagramErd-fontSize:18px;--st-component-diagramErd-titleFontSize:24px;--st-component-diagramErd-lineHeight:24px;--st-component-diagramErd-strokeWidth:1.5px";
  const paint=westShift>0?`<g transform="translate(${westShift} 0)">${paintInner}</g>`:paintInner;
  const toggleCss=scene.nodes.some(node=>node.kind==='zone'||node.kind==='erd')?`svg[data-display-scale="${fit.zoom}"]{--st-diagram-fit:${fit.zoom}}${toggleStyle}`:'';
  const svg=`<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewX} ${viewY} ${viewWidth} ${viewHeight}" width="${viewWidth*fit.zoom}" height="${viewHeight*fit.zoom}" data-viewport-width="${viewportWidth}" data-display-scale="${fit.zoom}"${fit.pans?' data-pans="true"':''} role="img" aria-label="${escape(options.title??input.document.documentId)}" font-family="Inter, system-ui, sans-serif"><title>${escape(options.title??input.document.documentId)}</title><style>@font-face{font-family:Inter;src:local('Inter');font-weight:100 900}svg:root{--st-font-sans:Inter,system-ui,sans-serif;--st-semantic-surface-raised:#fff;--st-semantic-surface-subtle:#f8fafc;--st-component-diagramZone-surface1:#fff;--st-component-diagramZone-surface2:#e9ebed;--st-semantic-text-primary:#172033;--st-semantic-text-secondary:#475569;--st-semantic-border-strong:#64748b;--st-semantic-border-subtle:#cbd5e1;${scene.r7Connectors ? `--st-semantic-border-interactive:#2563eb;--st-semantic-feedback-info:#2563eb;--st-component-diagramScene-edgeStroke:#64748b;--st-component-diagramScene-linkStroke:${LINK_STROKE_FALLBACK};--st-component-diagramScene-linkStrokeWidth:3.5px;--st-component-diagramScene-linkRelatedStrokeWidth:3.5px;--st-component-diagramScene-linkPrimaryStrokeWidth:3.5px;--st-component-diagramScene-linkEmphasisStroke:${LINK_EMPHASIS_STROKE_FALLBACK};--st-component-diagramScene-linkEmphasisStrokeWidth:5px;--st-component-diagramScene-linkDashDashed:8 6;--st-component-diagramScene-linkDashDotted:2 5;--st-component-diagramScene-edgeCornerRadius:16px;--st-component-diagramScene-edgeLabelSize:18px;${diagramToneCssDefaults()}}` : `--st-semantic-feedback-info:#2563eb${erdPaint?";"+erdStyleTokens:""}}`}${toggleCss}</style><defs>${defaultMarker}${extraMarkerDefs}${maskDef}</defs>${paint}</svg>`;
  return {svg,result,scene};
}
