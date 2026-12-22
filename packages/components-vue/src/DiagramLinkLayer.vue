<script setup lang="ts">
import { computed } from 'vue';
import { DEFAULT_FLOW_TOKENS, sceneLinks, type FlowTokens } from '@sentropic/diagram-canvas';
import type { LinkBridges, SceneEdgeModel, SceneModel, connectorMarkerIds } from '@sentropic/diagram-canvas/diagramSceneModel';

/** Every link of a scene, one component for all notations and both hosts: shafts, heads, markers and leaders. */
const props = defineProps<{
  scene: SceneModel;
  markerIds: ReturnType<typeof connectorMarkerIds>;
  maskId: string;
  radius: number;
  linkBridges?: LinkBridges | undefined;
  architecture: boolean;
  /** Leaders that carry the name of their label. */
  namedLeaders: { r7: boolean; plain: boolean };
  stateOf?: (occurrence: string) => string | undefined;
  flowTokens?: FlowTokens;
}>();
const drawn = computed(() => sceneLinks(props.scene, props));
const tokens = computed(() => props.flowTokens ?? DEFAULT_FLOW_TOKENS);
const pointsOf = (edge: SceneEdgeModel) => edge.points.map((point) => `${point.x},${point.y}`).join(' ');
// Only the numbered host passes `stateOf`. It never published the comb carrier.
const flowOf = (edge: SceneEdgeModel) => ({ ...(props.stateOf === undefined ? {} : { 'data-comb-carrier': undefined }), 'data-flow-step': edge.flow?.relation, 'data-flow-bundle': edge.bundle?.id, 'data-flow-state': props.stateOf?.(edge.occurrence) });
// A loop, not a condition: a false condition leaves a comment node in the scenes that draw no flow.
const flowEdge = (edge: SceneEdgeModel) => props.stateOf === undefined ? [] : [edge];
</script>

<template>
  <svg class="st-diagramSceneFigure-edges" :data-process-connectors="scene.processConnectors ? '' : undefined" aria-hidden="true">
    <defs><marker :id="markerIds.filled" viewBox="0 0 10 10" refX="9" refY="5" :markerUnits="scene.r7Connectors ? 'userSpaceOnUse' : undefined" :markerWidth="scene.r7Connectors ? '10.5' : '7'" :markerHeight="scene.r7Connectors ? '10.5' : '7'" orient="auto-start-reverse"><path d="M0 0L10 5L0 10Z" :fill="scene.r7Connectors && !scene.processConnectors ? 'var(--st-component-diagramScene-linkStroke, var(--st-semantic-text-primary, #0f172a))' : 'var(--st-component-diagramScene-edgeStroke, #64748b)'" /></marker><marker v-for="marker in drawn.markers" :key="marker.id" :id="marker.id" :data-arrowhead-kind="marker.kind" :data-arrowhead-emphasis="marker.emphasis" :viewBox="marker.viewBox" :refX="marker.refX" :refY="marker.refY" :markerUnits="marker.markerUnits" :markerWidth="marker.markerWidth" :markerHeight="marker.markerHeight" :orient="marker.orient"><path :d="marker.path" :fill="marker.fill" :stroke="marker.stroke" :stroke-width="marker.strokeWidth" /></marker><mask v-if="drawn.mask !== undefined" :id="maskId" maskUnits="userSpaceOnUse" v-bind="drawn.mask.region"><rect v-bind="drawn.mask.region" fill="#fff" /><rect v-for="(cutout, index) in drawn.mask.cutouts" :key="index" :data-scene-cutout="index" :x="cutout.x" :y="cutout.y" :width="cutout.width" :height="cutout.height" fill="#000" /></mask></defs>
    <g data-scene-connectors="" :mask="drawn.mask === undefined ? undefined : `url(#${maskId})`">
    <template v-for="{ edge, plan } in drawn.links" :key="edge.occurrence">
      <g v-if="plan.tag === 'g'" v-bind="plan.attributes" v-html="plan.markup" />
      <template v-else-if="plan.tag === 'path'">
        <path v-bind="{ ...plan.attributes, ...flowOf(edge) }" />
        <path v-if="plan.head !== undefined" v-bind="plan.head" />
      </template>
      <polyline v-else v-bind="{ ...plan.attributes, ...flowOf(edge) }" />
      <template v-for="{ directed } in flowEdge(edge)" :key="edge.occurrence"><template v-if="directed">
        <polyline class="st-diagramSceneFigure-flowHit" :data-flow-hit="edge.occurrence" :points="pointsOf(edge)" />
        <path v-for="(arrow, index) in edge.arrows" :key="index" class="st-diagramSceneFigure-flowArrow" :data-flow-arrow="edge.occurrence" :data-flow-state="stateOf?.(edge.occurrence)" :d="tokens.flowArrowPath" :transform="`translate(${arrow.tip.x} ${arrow.tip.y}) rotate(${arrow.angle}) translate(${-tokens.flowArrowLength} ${-tokens.flowArrowWidth / 2})`" />
      </template></template>
    </template>
    <g v-for="overlay in drawn.overlays" :key="overlay.key" v-bind="overlay.attributes" v-html="overlay.markup" />
    <template v-for="leader in drawn.leaders" :key="leader.key">
      <path v-if="leader.tag === 'path'" v-bind="leader.attributes" />
      <polyline v-else v-bind="leader.attributes" />
    </template>
    </g>
  </svg>
</template>
