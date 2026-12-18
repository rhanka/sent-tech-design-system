<script setup lang="ts">
import { computed } from 'vue';
import { archimateNodeFragment, archimateNodeTab, type Rect } from '@sentropic/diagram-canvas';
import type { CardLineMeasure } from '@sentropic/diagram-canvas/diagramCardModel';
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
const fragment = computed(() => archimateNodeFragment(props.document, props.node, props.measure));
const tab = computed(() => props.node.kind === 'zone' ? archimateNodeTab(props.document, props.node, props.measure) : undefined);
</script>

<template>
  <!-- archimate@2: the same fragment builder as renderSceneSvg and Svelte (one painter). -->
  <div class="st-diagramArchimate-svg" data-archimate-live="" role="presentation" @click="select">
    <svg xmlns="http://www.w3.org/2000/svg" aria-hidden="true" width="100%" height="100%" :viewBox="`0 0 ${box.width} ${box.height}`" v-html="fragment" />
  </div>
  <button
    v-if="node.kind === 'zone'"
    class="st-diagramArchimate-toggle"
    type="button"
    :style="tab === undefined ? undefined : `left:${tab.x ?? 0}px;width:${tab.width}px;height:${tab.height}px`"
    :aria-label="node.collapsed ? expand(node.text) : collapse(node.text)"
    :aria-expanded="!node.collapsed"
    @click="toggle"
  ></button>
</template>

<style>
  /* archimate@2 nodes (live reader); the toggle takes the size of the painted tab inline. */
  .st-diagramArchimate-svg { height: 100%; width: 100%; }
  .st-diagramArchimate-svg svg { display: block; overflow: visible; }
  .st-diagramArchimate-toggle { position: absolute; left: 0; top: 0; padding: 0; background: transparent; border: 0; cursor: pointer; }
  .st-diagramArchimate-toggle:focus-visible { outline: var(--st-component-diagramCard-borderWidth, 2px) solid var(--st-semantic-border-interactive); outline-offset: calc(-1 * var(--st-component-diagramCard-borderWidth, 2px)); }
</style>
