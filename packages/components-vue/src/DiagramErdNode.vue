<script setup lang="ts">
import { renderErdCardSvg } from '@sentropic/diagram-canvas';
import type { SceneNodeModel } from '@sentropic/diagram-canvas/diagramSceneModel';
defineProps<{ node: SceneNodeModel; expand: (title: string) => string; collapse: (title: string) => string; toggle: () => void }>();
</script>
<template>
  <template v-if="node.erd">
    <button class="st-diagramErd-toggle" type="button" :aria-label="node.collapsed ? expand(node.erd.title) : collapse(node.erd.title)" :aria-expanded="!node.collapsed" :style="`--st-erd-header-height: ${node.erd.headerHeight}px`" @click="toggle">{{ node.erd.title }}</button>
    <div class="st-diagramErd-svg"><svg :viewBox="`0 0 ${node.erd.width} ${node.erd.height}`" width="100%" height="100%" aria-hidden="true" v-html="renderErdCardSvg(node.erd)" /></div>
  </template>
</template>
<style>
  .st-diagramErd-toggle { position: absolute; inset: 0 0 auto; height: var(--st-erd-header-height); width: 100%; background: transparent; border: 0; color: transparent; cursor: pointer; }
  .st-diagramErd-svg { height: 100%; width: 100%; }
  /* The card is an SVG fragment (`renderErdCardSvg`), so it is parsed inside an
     `<svg>` whose viewBox is the plan box: injected into HTML the parser makes
     an XHTML `G` and every self-closing `<rect/>`/`<path/>` swallows the text
     that follows it. The stroke of the frame sits on the plan box edge, so the
     viewport must not clip it. */
  .st-diagramErd-svg svg { display: block; overflow: visible; }
  .st-diagramErd-toggle:focus-visible { outline: var(--st-component-diagramErd-strokeWidth) solid var(--st-semantic-border-interactive); outline-offset: calc(-1 * var(--st-component-diagramErd-strokeWidth)); }
</style>
