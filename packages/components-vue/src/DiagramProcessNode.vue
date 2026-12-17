<script setup lang="ts">
import { computed } from 'vue';
import { renderProcessCardSvg } from '@sentropic/diagram-canvas';
import type { SceneNodeModel } from '@sentropic/diagram-canvas/diagramSceneModel';
const props = defineProps<{ node: SceneNodeModel }>();
const svg = computed(() => {
  const box = props.node.processBox;
  if (box === undefined) return '';
  return renderProcessCardSvg(box);
});
</script>
<template>
  <div v-if="node.processBox" class="st-diagramProcess-svg" v-html="svg" />
</template>
<style>
  .st-diagramProcess-svg { height: 100%; width: 100%; }
</style>
