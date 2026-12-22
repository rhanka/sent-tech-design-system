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
// Only the numbered host passes `stateOf`. It never published the comb carrier.
const flowOf = (edge: SceneEdgeModel) => ({ ...(props.stateOf === undefined ? {} : { 'data-comb-carrier': undefined }), 'data-flow-step': edge.flow?.relation, 'data-flow-bundle': edge.bundle?.id, 'data-flow-state': props.stateOf?.(edge.occurrence) });
// A loop, not a condition: a false condition leaves a comment node in the scenes that draw no flow.
const flowEdge = (edge: SceneEdgeModel) => props.stateOf === undefined ? [] : [edge];
</script>

<template>
  <svg class="st-diagramSceneFigure-edges" :data-process-connectors="scene.processConnectors ? '' : undefined" aria-hidden="true">
    <defs><marker v-for="{ box, path } in drawn.markers" :key="box['id']" v-bind="box"><path v-bind="path" /></marker><mask v-if="drawn.mask !== undefined" :id="maskId" maskUnits="userSpaceOnUse" v-bind="drawn.mask.region"><rect v-bind="drawn.mask.region" fill="#fff" /><rect v-for="(cutout, index) in drawn.mask.cutouts" :key="index" :data-scene-cutout="index" :x="cutout.x" :y="cutout.y" :width="cutout.width" :height="cutout.height" fill="#000" /></mask></defs>
    <g data-scene-connectors="" :mask="drawn.mask === undefined ? undefined : `url(#${maskId})`">
    <template v-for="{ edge, plan, hit } in drawn.links" :key="edge.occurrence">
      <g v-if="plan.tag === 'g'" v-bind="plan.attributes" v-html="plan.markup" />
      <template v-else-if="plan.tag === 'path'">
        <path v-bind="{ ...plan.attributes, ...flowOf(edge) }" />
        <path v-if="plan.head !== undefined" v-bind="plan.head" />
      </template>
      <polyline v-else v-bind="{ ...plan.attributes, ...flowOf(edge) }" />
      <template v-for="{ directed } in flowEdge(edge)" :key="edge.occurrence"><template v-if="directed">
        <polyline class="st-diagramSceneFigure-flowHit" :data-flow-hit="edge.occurrence" :points="hit" />
        <path v-for="(arrow, index) in edge.arrows" :key="index" class="st-diagramSceneFigure-flowArrow" :data-flow-arrow="edge.occurrence" :data-flow-state="stateOf?.(edge.occurrence)" :d="tokens.flowArrowPath" :transform="`translate(${arrow.tip.x} ${arrow.tip.y}) rotate(${arrow.angle}) translate(${-tokens.flowArrowLength} ${-tokens.flowArrowWidth / 2})`" />
      </template></template>
    </template>
    <template v-for="overlay in drawn.overlays" :key="overlay.key">
      <g v-if="overlay.tag === 'g'" v-bind="overlay.attributes" v-html="overlay.markup" />
      <path v-else-if="overlay.tag === 'path'" v-bind="overlay.attributes" />
      <polyline v-else v-bind="overlay.attributes" />
    </template>
    </g>
  </svg>
</template>
