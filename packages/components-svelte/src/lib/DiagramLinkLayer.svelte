<script lang="ts">
  import { DEFAULT_FLOW_TOKENS, sceneLinks, type FlowTokens, type LinkPlan } from "@sentropic/diagram-canvas";
  import type { LinkBridges, SceneEdgeModel, SceneModel, SceneOccurrenceRef, connectorMarkerIds } from "@sentropic/diagram-canvas/diagramSceneModel";

  /** Every link of a scene, one component for all notations: shafts, heads, markers and leaders. */
  let { scene, markerIds, maskId, radius, linkBridges, architecture, nameLeaders, stateOf, flowTokens = DEFAULT_FLOW_TOKENS, style }: {
    scene: SceneModel;
    markerIds: ReturnType<typeof connectorMarkerIds>;
    maskId: string;
    radius: number;
    linkBridges?: LinkBridges | undefined;
    architecture: boolean;
    /** Plain leaders carry the name of their label too. */
    nameLeaders: boolean;
    stateOf: (occurrence: SceneOccurrenceRef) => string | undefined;
    flowTokens?: FlowTokens;
    style?: string | undefined;
  } = $props();

  const drawn = $derived(sceneLinks(scene, { markerIds, radius, linkBridges, architecture, namedLeaders: { r7: true, plain: nameLeaders } }));
  const pointsOf = (points: SceneEdgeModel["points"]) => points.map((point) => `${point.x},${point.y}`).join(" ");
</script>

{#snippet link(plan: LinkPlan, edge?: SceneEdgeModel)}
  {#if plan.tag === "g"}
    <g {...plan.attributes}>{@html plan.markup}</g>
  {:else if plan.tag === "path"}
    <path {...plan.attributes} data-flow-step={edge?.flow?.relation} data-flow-bundle={edge?.bundle?.id} data-flow-state={edge && stateOf(edge.occurrence)} />
    {#if plan.head}<path {...plan.head} />{/if}
  {:else}
    <polyline {...plan.attributes} data-flow-step={edge?.flow?.relation} data-flow-bundle={edge?.bundle?.id} data-flow-state={edge && stateOf(edge.occurrence)} />
  {/if}
{/snippet}

<svg class="st-diagramSceneFigure-edges" data-process-connectors={scene.processConnectors ? "" : undefined} aria-hidden="true" {style}>
  <defs><marker id={markerIds.filled} viewBox="0 0 10 10" refX="9" refY="5" markerUnits={scene.r7Connectors ? "userSpaceOnUse" : undefined} markerWidth={scene.r7Connectors ? "10.5" : "7"} markerHeight={scene.r7Connectors ? "10.5" : "7"} orient="auto-start-reverse"><path d="M0 0L10 5L0 10Z" fill={scene.r7Connectors && !scene.processConnectors ? "var(--st-component-diagramScene-linkStroke, var(--st-semantic-text-primary, #0f172a))" : "var(--st-component-diagramScene-edgeStroke, #64748b)"} /></marker>{#each drawn.markers as marker (marker.id)}<marker id={marker.id} data-arrowhead-kind={marker.kind} data-arrowhead-emphasis={marker.emphasis} viewBox={marker.viewBox} refX={marker.refX} refY={marker.refY} markerUnits={marker.markerUnits} markerWidth={marker.markerWidth} markerHeight={marker.markerHeight} orient={marker.orient}><path d={marker.path} fill={marker.fill} stroke={marker.stroke} stroke-width={marker.strokeWidth} /></marker>{/each}{#if drawn.mask !== undefined}<mask id={maskId} maskUnits="userSpaceOnUse" {...drawn.mask.region}><rect {...drawn.mask.region} fill="#fff" />{#each drawn.mask.cutouts as cutout, index (index)}<rect data-scene-cutout={index} x={cutout.x} y={cutout.y} width={cutout.width} height={cutout.height} fill="#000" />{/each}</mask>{/if}</defs>
  <g data-scene-connectors="" mask={drawn.mask === undefined ? undefined : `url(#${maskId})`}>
    {#each drawn.links as { edge, plan } (edge.occurrence)}
      {@render link(plan, edge)}
      {#if edge.directed}
        <polyline class="st-diagramSceneFigure-flowHit" data-flow-hit={edge.occurrence} points={pointsOf(edge.points)} />
        {#each edge.arrows as arrow, index (index)}
          <path class="st-diagramSceneFigure-flowArrow" data-flow-arrow={edge.occurrence} data-flow-state={stateOf(edge.occurrence)} d={flowTokens.flowArrowPath} transform={`translate(${arrow.tip.x} ${arrow.tip.y}) rotate(${arrow.angle}) translate(${-flowTokens.flowArrowLength} ${-flowTokens.flowArrowWidth / 2})`} />
        {/each}
      {/if}
    {/each}
    {#each drawn.overlays as overlay (overlay.key)}<g {...overlay.attributes}>{@html overlay.markup}</g>{/each}
    {#each drawn.leaders as leader (leader.key)}{@render link(leader)}{/each}
  </g>
</svg>

<style>
  .st-diagramSceneFigure-flowHit { fill: none; stroke: var(--st-component-diagramScene-flowHitStroke); stroke-width: var(--st-component-diagramScene-flowHitWidth); pointer-events: stroke; cursor: pointer; }
  .st-diagramSceneFigure-edge[data-flow-step] { stroke: var(--st-component-diagramScene-flowStroke); stroke-width: var(--st-component-diagramScene-flowStrokeWidth); }
  .st-diagramSceneFigure-flowArrow { fill: var(--st-component-diagramScene-flowStroke); }
  .st-diagramSceneFigure-edge[data-flow-state="primary"] { stroke: var(--st-component-diagramScene-flowPrimaryStroke); stroke-width: var(--st-component-diagramScene-flowPrimaryStrokeWidth); }
  .st-diagramSceneFigure-edge[data-flow-state="related"] { stroke: var(--st-component-diagramScene-flowStroke); stroke-width: var(--st-component-diagramScene-flowRelatedStrokeWidth); }
  .st-diagramSceneFigure-flowArrow[data-flow-state="primary"] { fill: var(--st-component-diagramScene-flowPrimaryStroke); }
  .st-diagramSceneFigure-edges {
    height: var(--st-component-diagramCard-ruleHeight);
    left: 0;
    overflow: visible;
    pointer-events: none;
    position: absolute;
    top: 0;
    width: var(--st-component-diagramCard-ruleHeight);
  }
  .st-diagramSceneFigure-edge {
    fill: none;
    stroke: var(--st-component-diagramScene-edgeStroke, var(--st-semantic-border-strong));
    stroke-linejoin: round;
    stroke-width: var(--st-component-diagramZone-borderWidth, 1.5px);
    vector-effect: non-scaling-stroke;
  }
  .st-diagramSceneFigure-edge[data-connector-mode="r7"] {
    stroke: var(--st-component-diagramScene-linkStroke, var(--st-semantic-text-primary, #0f172a));
    stroke-width: var(--st-diagram-link-stroke-width, var(--st-component-diagramScene-linkStrokeWidth, 3.5px));
    vector-effect: none;
  }
  .st-diagramSceneFigure-edge[data-connector-mode="r7"][data-edge-arrowhead="none"] {
    stroke-width: var(--st-diagram-link-related-stroke-width, var(--st-component-diagramScene-linkRelatedStrokeWidth, 3.5px));
  }
  .st-diagramSceneFigure-edges[data-process-connectors] .st-diagramSceneFigure-edge[data-connector-mode="r7"] {
    stroke: var(--st-component-diagramScene-edgeStroke, var(--st-semantic-border-strong));
    stroke-width: var(--st-component-diagramScene-processStrokeWidth, 2.5px);
    vector-effect: non-scaling-stroke;
  }
  .st-diagramSceneFigure-edges[data-process-connectors] .st-diagramSceneFigure-edge[data-connector-mode="r7"][data-edge-emphasis="emphasis"] {
    stroke: var(--st-component-diagramScene-linkEmphasisStroke, var(--st-semantic-border-interactive));
    stroke-width: var(--st-component-diagramScene-processStrokeWidth, 2.5px);
    vector-effect: non-scaling-stroke;
  }
  .st-diagramSceneFigure-edge[data-connector-mode="r7"][data-edge-emphasis="emphasis"] {
    stroke: var(--st-component-diagramScene-linkEmphasisStroke, var(--st-semantic-border-interactive));
    stroke-width: var(--st-diagram-link-emphasis-stroke-width, var(--st-component-diagramScene-linkEmphasisStrokeWidth, 5px));
  }
</style>
