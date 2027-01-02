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
  connectorDashPaint,
  connectorMarkerIds,
  DEFAULT_EDGE_CORNER_RADIUS,
  DEFAULT_EDGE_LABEL_SIZE,
  DEFAULT_LINK_STROKE_WIDTH,
  layoutScene,
  resolveSceneLabels,
  LINK_LEGEND_CORNER_RADIUS,
  linkLegendSwatchGeometry,
  resolveSceneAtPaintZoom,
  sceneFit,
  sceneNodesOnPlane,
  sceneUsesFlowConnectors,
  type SceneLayoutInput,
  type PhoneLegendsBelowFrame,
  type SceneNodeModel,
} from './diagramSceneModel.js';
import { PHONE_MAX_WIDTH } from '../layout/types.js';
import { cardLineMeasurer, cardMeasureFromLines, defaultCardMeasure, sceneCardMeasure, type CardLineMeasure, type CardLayout, type ZoneLayout } from './diagramCardModel.js';
import { renderCardSvg, toggleStyle } from './renderCardSvg.js';
import { leaderKey, sceneElement, sceneLinks, sceneMarkers, sceneMaxDisplayScale, sceneNotation, type ElementContext, type LinkPlan, type PlanAttributes } from './notation.js';
import { withArchimateMetrics } from '../layout/archimateGeometry.js';
import { renderZoneSvg } from './renderZoneSvg.js';
import { getDiagramGlyph } from './registry.js';
const escape = (text:string) => text.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const attributes=(values:PlanAttributes)=>Object.entries(values).map(([name,value])=>value===undefined?'':` ${name}="${escape(String(value))}"`).join('');
/** Attributes of a printed shaft, in print order. What only a live host reads is left out. */
const SHAFT_ATTRIBUTES='data-scene-edge data-scene-leader points data-connector-mode d data-edge-tip data-edge-pullback data-edge-stroke data-edge-arrowhead data-edge-emphasis fill stroke stroke-width vector-effect stroke-linejoin stroke-dasharray style marker-end'.split(' ');
const shaft=(plan:LinkPlan,paint:PlanAttributes)=>{
  const values:PlanAttributes={...plan.attributes,fill:'none',...paint};
  return `<${plan.tag}${attributes(Object.fromEntries(SHAFT_ATTRIBUTES.map(name=>[name,values[name]])))}/>`;
};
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
  /** Choose which legends use the reader's full-width position below phone drawings. */
  phoneLegendsBelowFrame?: PhoneLegendsBelowFrame;
  /** Optional lower diagramScene.maxDisplayScale token for a static theme. */
  maxDisplayScale?: number;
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
  const {scale}=sceneNotation(input.document);
  const maxDisplayScale=sceneMaxDisplayScale(input.document,options.maxDisplayScale,result.fit.erdScale);
  const viewport={architecture,maxDisplayScale,viewWidth:viewportWidth,windowHeight:options.windowHeight??900,fitToWindow:options.fitToWindow??false,...(scale===undefined?{}:{minReadableScale:scale.min}),...(result.fit.narrowCards?{portrait:true,...(input.minReadableScale===undefined||scale!==undefined?{}:{minReadableScale:input.minReadableScale})}:{}),
    phoneLegendsBelowFrame: options.phoneLegendsBelowFrame ?? "none"};
  // sequence@1 paints its own time-space matrix: lifelines, message rows,
  // activations and frames are geometry, not routed connectors.
  if(input.document.profileRefs.length===1&&input.document.profileRefs[0]==='sequence@1'){
    // Same resolved measurer the layout used, so a wrapped header or label
    // never disagrees with the box the layout sized from it.
    const sequencePainter=getProfilePainter('sequence');
    const lines=measuredInput.measureLines;
    const geometry=sequencePainter.sequenceGeometry(input.document,lines===undefined?undefined:(request)=>({width:lines(request).width}));
    const svg=sequencePainter.renderSequenceSvg(input.document,geometry,maxDisplayScale);
    // The scene model stays part of the result for every profile: its bounds
    // are the drawing, which is what a host camera frames.
    const scene=resolveSceneAtPaintZoom(result,measuredInput,viewport,true);
    return {svg,result,scene};
  }
  const isProcess=sceneUsesFlowConnectors(input.document.profileRefs);
  // The committed fit can lower the camera ceiling.
  const resolvedViewport=result.fit.erdScale===undefined?viewport
    :{...viewport,minReadableScale:maxDisplayScale};
  // Defect B (rapport fixe + défilement): r7 heads, label clearances and
  // cutouts sized at the actual paint zoom (shared helper, also used by the
  // live hosts), so the 3.5/2 and 5/2 ratios hold in every state.
  const scene=resolveSceneAtPaintZoom(result,measuredInput,resolvedViewport,isProcess);
  const legendLang = scene.legendLanguage === undefined || scene.legendLanguage === scene.locale ? '' : ` lang="${scene.legendLanguage}"`;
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
  const below = scene.linkLegend?.belowFrame ? scene.linkLegend : undefined;
  const rolesBelow = scene.processLegend?.belowFrame ? scene.processLegend : undefined;
  const legendGap = 12;
  const drawingWidth = svgBox.width + padWest + padEast;
  const drawingHeight = svgBox.height + padNorth + padSouth;
  const linkLegendHeight = below ? below.rect.height + legendGap : 0;
  const rolesHeight = rolesBelow ? rolesBelow.rect.height + legendGap : 0;
  const viewWidth = below || rolesBelow ? Math.max(drawingWidth, viewportWidth / fit.zoom) : drawingWidth;
  const viewHeight = drawingHeight + (linkLegendHeight + rolesHeight) / fit.zoom;
  const viewX = frameX - padWest - (viewWidth - drawingWidth) / 2;
  const viewY = frameY - padNorth;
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
  const markerDefs=sceneMarkers(scene,scene.edges,markerIds).map(({box,path})=>`<marker${attributes(box)}><path${attributes(path)}/></marker>`).join('');
  const {links,heads,overlays,mask}=sceneLinks(scene,{radius:cornerRadius,ink:restingInk,linkBridges:input.linkBridges,architecture,markerIds,namedLeaders:{r7:true,plain:false}});
  const edges=links.map(({edge,plan})=>{
    if(plan.tag==='g')return plan.markup;
    const {stroke,width,nonScaling}=sceneConnectorPaint(edge,isProcess,strokeMetrics);
    // A flow link has no arrowhead at rest in a live host, where its arrows are drawn apart.
    const marker=edge.r7?{}:{'marker-end':edge.markers===undefined?`url(#${markerIds.filled})`:undefined};
    return shaft(plan,{stroke,'stroke-width':width,'vector-effect':nonScaling&&'non-scaling-stroke','stroke-linejoin':'round',...marker})
      +(plan.head?`<path${attributes({...plan.head,class:undefined})}/>`:'')+(edge.markers??'');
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
  const elements:ElementContext={
    document:input.document,measureFor,measure:measureFor(false),phoneInset:result.fit.archimatePhone===true,
    strings:scene.locale === 'fr' ? resolveSceneLabels('fr') : {expand:()=>'Expand',collapse:()=>'Collapse'},foldableCards:input.foldableCards,fixed:supportsAuthoredGeometry&&input.authoredGeometry!==undefined,
    completeText:result.fit.narrowCards===true&&!architecture&&input.compactPortrait!==true,
    containerPadding:input.metrics?.containerPadding,r7Connectors:scene.r7Connectors,resolveGlyph:input.resolveGlyph??getDiagramGlyph,
  };
  const drawNode=(node:SceneNodeModel)=>{
    const authoredLegendAttr=scene.r7Connectors&&node.presentation?.form==='legend'
      ? ' data-authored-legend=""'+(scene.locale === undefined && input.legendTitle === undefined ? '' : legendLang)
      : '';
    const placed=(content:string)=>`<g data-scene-occurrence="${escape(node.occurrence)}"${authoredLegendAttr} transform="translate(${node.rect.x} ${node.rect.y})">${content}</g>`;
    const element=sceneElement(node,()=>node.rect,elements);
    if(element.role==='label'){
      if(node.kind==='legend-key'&&node.swatch!==undefined){
        const swY=(node.rect.height-16)/2;
        return `<g data-scene-occurrence="${escape(node.occurrence)}" transform="translate(${node.rect.x} ${node.rect.y})"><rect data-legend-key-swatch="" x="0" y="${swY}" width="24" height="16" rx="4" fill="${escape(node.swatch.fill)}" stroke="${escape(node.swatch.stroke)}" stroke-width="1"/><text x="32" y="${node.rect.height/2+7}" fill="var(--st-component-diagramCard-text, #172033)">${escape(node.text)}</text></g>`;
      }
      return authoredLegendAttr?`<text data-scene-occurrence="${escape(node.occurrence)}"${authoredLegendAttr} x="${node.rect.x}" y="${node.rect.y+24}">${escape(node.text)}</text>`:`<text x="${node.rect.x}" y="${node.rect.y+24}">${escape(node.text)}</text>`;
    }
    if(element.props.drawing!==undefined)return placed(element.props.drawing.markup);
    const measure=measureFor(node.collapsed);
    const rendered=element.role==='container'?renderZoneSvg(element.props,{measure,sceneStyles:true}):renderCardSvg(element.props,measure,{sceneStyles:true});
    if(rendered.kind!=='rendered')throw new Error('Content must never refuse a component');
    options.onComponentLayout?.(node,rendered.layout);
    const cl=node.combinedLegend;
    const combinedSvg=cl===undefined?'':`<g transform="translate(0 ${cl.topOffset-cl.rowGap})"><path d="M${cl.padding} 0.5H${node.rect.width-cl.padding}" stroke="var(--st-component-diagramScene-labelBorder, #cbd5e1)"/><g transform="translate(0 ${cl.rowGap})">${drawLegendRowsSvg(cl.entries,cl.entityMarks,{padding:cl.padding,swatchWidth:cl.swatchWidth,swatchHeight:cl.swatchHeight,swatchGap:cl.swatchGap,fontSize:cl.fontSize})}</g></g>`;
    return placed(rendered.svg+combinedSvg);
  };
  // Expanded zone surfaces are opaque: they paint under the connectors, the boxes above them.
  // Heads a notation draws are one layer above every shaft: a shared fan paints its head once, over all its members.
  // The connector layer is masked over the footer text the frames paint themselves.
  // The parent group translates the entire mask with the paint. Its
  // cutouts stay in connector coordinates, including on a panned phone.
  const box4=({x,y,width,height}:{x:number;y:number;width:number;height:number})=>attributes({x,y,width,height});
  const maskDef=mask===undefined?'':`<mask id="scene-connector-mask" maskUnits="userSpaceOnUse"${box4(mask.region)}><rect${box4(mask.region)} fill="#fff"/>${mask.cutouts.map(cutout=>`<rect data-scene-cutout=""${box4(cutout)} fill="#000"/>`).join('')}</mask>`;
  const connectors=`<g data-scene-connectors=""${mask===undefined?'':' mask="url(#scene-connector-mask)"'}>${edges}${heads}</g>`;
  const frames=sceneNodesOnPlane(scene.nodes,'frame').map(drawNode).join('');
  const boxes=sceneNodesOnPlane(scene.nodes,'box').map(drawNode).join('');
  const labels=scene.labels.map(label=>{
    const b=label.box;
    const surface=label.pill?.surface ?? "var(--st-component-diagramScene-labelSurface, #ffffff)";
    const ink=label.pill?.text ?? "var(--st-component-diagramScene-labelText, #172033)";
    const border=label.pill === undefined
      ? 'stroke="var(--st-component-diagramScene-labelBorder, #cbd5e1)"'
      : `stroke="${label.pill.stroke}" stroke-width="${label.pill.width}"${label.pill.nonScaling?' vector-effect="non-scaling-stroke"':''}`;
    // Phone panels retain compact labels. Grid labels use the scene metrics.
    const labelSize=label.erdPhone ? 12 : edgeLabelSize;
    const labelLineHeight=label.erdPhone ? 16 : Math.round(22*(edgeLabelSize/DEFAULT_EDGE_LABEL_SIZE));
    const firstBaseline=label.erdPhone ? 15.5 : label.erdPill ? 21 : Math.round(edgeLabelSize + (architecture && label.pill ? 2 * edgeLabelSize / DEFAULT_EDGE_LABEL_SIZE : 0));
    let text='';
    if(label.bundle){
      text=`<text x="${b.width/2}" y="${labelLineHeight}" text-anchor="middle">${escape(label.bundle.header)}</text>`;
      label.bundle.groups.forEach((group,index)=>{
        text+=`<g data-bundle-relation="${index}"><path d="M0 ${group.top}H${b.width}" stroke="var(--st-component-diagramScene-labelBorder, #cbd5e1)"/><text x="5" y="${group.top+labelLineHeight}">•</text>`;
        group.lines.forEach((line,i)=>{text+=`<text x="22" y="${group.top+labelLineHeight+i*labelLineHeight}">${escape(line)}</text>`;});text+='</g>';
      });
    }else label.lines.forEach((line,i)=>{text+=`<text x="${b.width/2}" y="${firstBaseline+i*labelLineHeight}" text-anchor="middle">${escape(line)}</text>`;});
    const plan=label.erdPill?undefined:overlays.find(({key})=>key===leaderKey(label.occurrence));
    const leader=plan===undefined?'':shaft(plan,plan.tag==='path'
      ?{stroke:restingInk,'stroke-width':linkStrokeWidth,'vector-effect':worldStrokes?undefined:'non-scaling-stroke','stroke-linejoin':'round'}
      :{stroke:EDGE_STROKE});
    const pillRx = label.pill ? ` rx="${architecture && !label.erdPill && label.lines.length > 1 ? 10 : b.height / 2}"` : "";
    return leader+`<g data-scene-label="${escape(label.occurrence)}"${label.erdPill?' data-erd-pill=""':''} transform="translate(${b.x} ${b.y})" font-size="${labelSize}" fill="${ink}"><rect width="${b.width}" height="${b.height}"${pillRx} fill="${surface}" ${border}/>${text}</g>`;
  }).join('');
  const legendSvg=(l:{title:string;anchor:string;rect:{x:number;y:number;width:number;height:number};padding:number;headerHeight:number;fontSize:number},rows:string,mark='')=>{
    const r=l.rect;
    const ruleY=l.padding+l.headerHeight-0.5;
    const titleY=l.padding+l.headerHeight/2+l.fontSize*0.35;
    return `<g data-scene-legend="" data-legend-anchor="${escape(l.anchor)}"${mark} transform="translate(${r.x} ${r.y})"><rect width="${r.width}" height="${r.height}" rx="${LINK_LEGEND_CORNER_RADIUS}" fill="var(--st-component-diagramScene-labelSurface, #ffffff)" stroke="var(--st-component-diagramScene-labelBorder, #cbd5e1)" stroke-width="1.5"/><text x="${l.padding}" y="${titleY}" font-size="${l.fontSize}" font-weight="700" fill="var(--st-component-diagramScene-labelText, #172033)">${escape(l.title)}</text><path d="M${l.padding} ${ruleY}H${r.width-l.padding}" stroke="var(--st-component-diagramScene-labelBorder, #cbd5e1)"/>${rows}</g>`;
  };
  const belowLegendSvg = (l: Parameters<typeof legendSvg>[0], rows: string, offset: number, mark: string) => {
    const rect = { x: 1, y: 10, width: viewportWidth - 2, height: l.rect.height };
    return `<g transform="translate(${viewX - westShift} ${viewY + drawingHeight + offset / fit.zoom}) scale(${1 / fit.zoom})">${legendSvg({ ...l, rect }, rows, mark)}</g>`;
  };
  const linkLegend=(()=>{
    // A compact scene can use 12px connector labels. Its standalone key
    // follows the live legend's 1rem reading size instead.
    const l = below ? { ...below, fontSize: Math.max(16, below.fontSize) } : scene.linkLegend;
    if(l!==undefined){
      const rows = drawLegendRowsSvg(l.entries, l.entityMarks, l);
      if (!below) return legendSvg(l, rows, legendLang);
      // Reserve the extra height only after fitting. Keep the swatches and text
      // in CSS pixels even when the drawing needs a much smaller scale.
      return belowLegendSvg(l, rows, 0, legendLang);
    }
    return '';
  })();
  const processLegend=(()=>{
    const p = rolesBelow ? { ...rolesBelow, fontSize: Math.max(16, rolesBelow.fontSize) } : scene.processLegend;
    if(p===undefined)return '';
    const rows=p.entries.map((entry)=>{
      const swatchY=entry.rowY+(entry.rowHeight-p.swatchHeight)/2;
      const textX=p.padding+p.swatchWidth+p.swatchGap;
      const textY=entry.rowY+entry.rowHeight/2+p.fontSize*0.35;
      return `<g data-process-role="${escape(entry.category)}"><rect x="${p.padding}" y="${swatchY}" width="${p.swatchWidth}" height="${p.swatchHeight}" rx="4" fill="${escape(entry.fill)}" stroke="${escape(entry.stroke)}" stroke-width="1.5"/><text x="${textX}" y="${textY}" font-size="${p.fontSize}" fill="var(--st-component-diagramScene-labelText, #172033)">${escape(entry.label)}</text></g>`;
    }).join('');
    const mark = ' data-process-legend=""';
    return rolesBelow ? belowLegendSvg(p, rows, linkLegendHeight, mark) : legendSvg(p, rows, mark);
  })();
  // Defect B scroll frame: a scene the readability floor cannot fit (fit pans)
  // keeps its native width inside the horizontally scrolling viewport instead
  // of being CSS-shrunk a second time (`dossier-page.css` drops `max-width`
  // for `data-pans`). `Tout voir` stays the opt-in whole-scene fit.
  // The F3 west shift wraps the paint so the translated content and the
  // viewBox origin agree; metadata attributes keep world coordinates.
  const paintInner=`${frames}${connectors}${boxes}${labels}${linkLegend}${processLegend}`;
  // An ERD scene is the only family whose standalone document needs the ERD
  // paint tokens: every other family keeps its exact bytes, and the committed
  // references in tests/layout/__references__ prove it.
  const erdPaint=scene.nodes.some(node=>node.kind==="erd");
  const erdStyleTokens="--st-semantic-surface-default:#ffffff;--st-semantic-border-interactive:currentColor;--st-component-diagramErd-fontFamily:var(--st-font-sans,Inter,system-ui,sans-serif);--st-component-diagramErd-fontSize:18px;--st-component-diagramErd-titleFontSize:24px;--st-component-diagramErd-lineHeight:24px;--st-component-diagramErd-strokeWidth:1.5px";
  const paint=westShift>0?`<g transform="translate(${westShift} 0)">${paintInner}</g>`:paintInner;
  const toggleCss=paintInner.includes('data-fold-button')?`svg[data-display-scale="${fit.zoom}"]{--st-diagram-fit:${fit.zoom}}${toggleStyle}`:'';
  const svg=`<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewX} ${viewY} ${viewWidth} ${viewHeight}" width="${viewWidth*fit.zoom}" height="${viewHeight*fit.zoom}" data-viewport-width="${viewportWidth}"${scene.locale === undefined ? "" : ` lang="${scene.locale}"`} data-display-scale="${fit.zoom}"${fit.pans?' data-pans="true"':''} role="img" aria-label="${escape(options.title??input.document.documentId)}" font-family="Inter, system-ui, sans-serif"><title>${escape(options.title??input.document.documentId)}</title><style>@font-face{font-family:Inter;src:local('Inter');font-weight:100 900}svg:root{--st-font-sans:Inter,system-ui,sans-serif;--st-semantic-surface-raised:#fff;--st-semantic-surface-subtle:#f8fafc;--st-component-diagramZone-surface1:#fff;--st-component-diagramZone-surface2:#e9ebed;--st-semantic-text-primary:#172033;--st-semantic-text-secondary:#475569;--st-semantic-border-strong:#64748b;--st-semantic-border-subtle:#cbd5e1;${scene.r7Connectors ? `--st-semantic-border-interactive:#2563eb;--st-semantic-feedback-info:#2563eb;--st-component-diagramScene-edgeStroke:#64748b;--st-component-diagramScene-linkStroke:${LINK_STROKE_FALLBACK};--st-component-diagramScene-linkStrokeWidth:3.5px;--st-component-diagramScene-linkRelatedStrokeWidth:3.5px;--st-component-diagramScene-linkPrimaryStrokeWidth:3.5px;--st-component-diagramScene-linkEmphasisStroke:${LINK_EMPHASIS_STROKE_FALLBACK};--st-component-diagramScene-linkEmphasisStrokeWidth:5px;--st-component-diagramScene-linkDashDashed:8 6;--st-component-diagramScene-linkDashDotted:2 5;--st-component-diagramScene-edgeCornerRadius:16px;--st-component-diagramScene-edgeLabelSize:18px;${diagramToneCssDefaults()}}` : `--st-semantic-feedback-info:#2563eb${erdPaint?";"+erdStyleTokens:""}}`}${toggleCss}</style><defs>${markerDefs}${maskDef}</defs>${paint}</svg>`;
  return {svg,result,scene};
}

/** Static output of the same ordered shapes consumed by interactive hosts. */
export function serializeView(plan: import("../views/scene.js").ViewPlan): string {
  const print = (shape: import("../views/model.js").Shape): string => {
    const open = `<${shape.tag}${attributes(shape.attrs)}`;
    if (!shape.children && shape.content === undefined) return open + "/>";
    return open + ">" + escape(shape.content ?? "") + (shape.children ?? []).map(print).join("") + `</${shape.tag}>`;
  };
  // Embed the shared fold-button stylesheet in the DRAWING svg only, when a
  // real fold button is painted, and publish the scale really applied to
  // that drawing (`fit` = its rendered width / its viewBox width) so the
  // hit-rect rule keeps a 44 px on-screen target. The legend wrapper around
  // it has its own 1:1 viewBox and must never be mistaken for the drawing.
  const withToggleStyle = (drawingSvg: string, fit: number): string => {
    if (!drawingSvg.includes('data-fold-button')) return drawingSvg;
    const opening = /<svg[^>]*>/.exec(drawingSvg)?.[0] ?? "";
    if (!opening) return drawingSvg;
    const tag = fit > 0 && /\bstyle="/.test(opening)
      ? opening.replace(/\bstyle="/, `style="--st-diagram-fit:${fit};`)
      : fit > 0
        ? opening.replace(/>$/, ` style="--st-diagram-fit:${fit}">`)
        : opening;
    return drawingSvg.includes("[data-fold-button]{")
      ? drawingSvg.replace(opening, () => tag)
      : drawingSvg.replace(opening, () => tag + `<style>${toggleStyle}</style>`);
  };
  const rootFit = (attrs: import("../views/model.js").Attrs): number => {
    const width = Number(attrs.width);
    const viewWidth = Number(String(attrs.viewBox ?? "").trim().split(/\s+/)[2]);
    return width > 0 && viewWidth > 0 ? width / viewWidth : 0;
  };
  if (!plan.legend) return withToggleStyle(print(plan.root), rootFit(plan.root.attrs));
  const key = plan.legend.root;
  const keyWidth = Number(key.attrs.width);
  const width = plan.legend.typeKey
    ? Math.max(keyWidth, Math.min(plan.legend.viewportWidth || Infinity, plan.width * plan.maxDisplayScale))
    : keyWidth;
  const scale = Math.min(width / plan.width, plan.maxDisplayScale);
  const drawing = { ...plan.root, attrs: { ...plan.root.attrs, width, height: plan.height * scale } };
  const height = plan.height * scale + Number(key.attrs.height);
  const styledDrawing = withToggleStyle(print(drawing), width / plan.width);
  const outer = `<svg${attributes({
    xmlns: plan.root.attrs.xmlns, role: "img", "aria-label": plan.root.attrs["aria-label"],
    "font-family": plan.root.attrs["font-family"], width, height, viewBox: [0, 0, width, height].join(" "),
  })}>`;
  return outer + styledDrawing + print({ ...key, attrs: { ...key.attrs, y: plan.height * scale } }) + "</svg>";
}
