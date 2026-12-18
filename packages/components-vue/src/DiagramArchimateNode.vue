<script setup lang="ts">
import { computed } from 'vue';
import DiagramFoldToggle from './DiagramFoldToggle.vue';
import { archimateNodeFragment, type Rect } from '@sentropic/diagram-canvas';
import { archimateFoldSide, type CardLineMeasure } from '@sentropic/diagram-canvas/diagramCardModel';
import type { SceneDocument, SceneNodeModel } from '@sentropic/diagram-canvas/diagramSceneModel';

const props = defineProps<{
  document: SceneDocument;
  node: SceneNodeModel;
  measure: CardLineMeasure;
  rect?: Rect;
  expand: (title: string) => string;
  collapse: (title: string) => string;
  select: () => void;
  toggle: () => void;
}>();

const box = computed(() => props.rect ?? props.node.rect);
const fragment = computed(() => archimateNodeFragment(props.document, props.node, props.measure, { live: true }));
</script>

<template>
  <!-- archimate@2: the same fragment builder as renderSceneSvg and Svelte (one painter). -->
  <div class="st-diagramArchimate-svg" data-archimate-live="" role="presentation" @click="select">
    <svg xmlns="http://www.w3.org/2000/svg" aria-hidden="true" width="100%" height="100%" :viewBox="`0 0 ${box.width} ${box.height}`" v-html="fragment" />
  </div>
  <DiagramFoldToggle v-if="node.kind === 'zone'" profile="Archimate" :collapsed="node.collapsed"
    :side="archimateFoldSide(document.entities[node.entity]?.type, node.presentation?.foldSide)"
    :label="node.collapsed ? expand(node.text) : collapse(node.text)" :on-toggle="toggle" />
</template>

<style>
  /* The native fold button is a sibling of the profile drawing. */
  .st-diagramArchimate-svg { height: 100%; width: 100%; }
  .st-diagramArchimate-svg svg { display: block; overflow: visible; }
</style>
