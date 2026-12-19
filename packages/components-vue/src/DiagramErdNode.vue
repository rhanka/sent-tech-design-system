<script setup lang="ts">
import DiagramFoldToggle from './DiagramFoldToggle.vue';
import { renderErdCardSvg } from '@sentropic/diagram-canvas';
import type { SceneNodeModel } from '@sentropic/diagram-canvas/diagramSceneModel';
defineProps<{ node: SceneNodeModel; expand: (title: string) => string; collapse: (title: string) => string; toggle: () => void }>();
</script>
<template>
  <template v-if="node.erd">
    <div class="st-diagramErd-svg"><svg :viewBox="`0 0 ${node.erd.width} ${node.erd.height}`" width="100%" height="100%" aria-hidden="true" v-html="renderErdCardSvg(node.erd, { live: true })" /></div>
    <DiagramFoldToggle profile="Erd" :header-height="node.erd.headerHeight" :collapsed="node.collapsed"
      :label="node.collapsed ? expand(node.erd.title) : collapse(node.erd.title)" :on-toggle="toggle" />
  </template>
</template>
<style>
  .st-diagramErd-svg { height: 100%; width: 100%; }
  /* The card is an SVG fragment (`renderErdCardSvg`), so it is parsed inside an
     `<svg>` whose viewBox is the plan box: injected into HTML the parser makes
     an XHTML `G` and every self-closing `<rect/>`/`<path/>` swallows the text
     that follows it. The stroke of the frame sits on the plan box edge, so the
     viewport must not clip it. */
  .st-diagramErd-svg svg { display: block; overflow: visible; }
</style>
