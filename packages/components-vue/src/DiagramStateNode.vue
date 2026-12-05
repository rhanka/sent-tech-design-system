<script setup lang="ts">
import { computed } from 'vue';
import { renderStateBoxSvg } from '@sentropic/diagram-canvas';
import type { SceneNodeModel } from '@sentropic/diagram-canvas/diagramSceneModel';
const props = defineProps<{ node: SceneNodeModel }>();
const svg = computed(() => {
  const box = props.node.stateBox;
  if (box === undefined) return '';
  return `<svg xmlns="http://www.w3.org/2000/svg" class="st-diagramStateCard" aria-hidden="true" width="100%" height="100%" viewBox="0 0 ${box.width} ${box.height}" style="font-family:var(--st-font-sans, Inter, system-ui, sans-serif)">${renderStateBoxSvg(box)}</svg>`;
});
</script>
<template>
  <div v-if="node.stateBox" class="st-diagramState-svg" v-html="svg" />
</template>
<style>
  .st-diagramState-svg { height: 100%; width: 100%; }
</style>
