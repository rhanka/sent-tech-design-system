<script setup lang="ts">
import type { CardDrawing } from '@sentropic/diagram-canvas';
import DiagramFoldToggle from './DiagramFoldToggle.vue';
import type { DiagramCardToggle } from './diagramCardModel.js';

/** The part the shared card and container mount when the notation draws the element itself. */
defineProps<{ drawing: CardDrawing; toggle?: DiagramCardToggle | undefined; select: () => void }>();
</script>

<template>
  <div v-if="drawing.svg" v-bind="drawing.attributes" @click="drawing.selectable && select()"><svg v-bind="drawing.svg" v-html="drawing.markup" /></div>
  <div v-else v-bind="drawing.attributes" v-html="drawing.markup" />
  <DiagramFoldToggle v-if="toggle !== undefined" v-bind="{ ...drawing.toggle, ...toggle }" />
</template>

<style>
  /* The native fold button is a sibling of the drawing. */
  .st-diagramArchimate-svg, .st-diagramErd-svg, .st-diagramProcess-svg, .st-diagramState-svg { height: 100%; width: 100%; }
  /* The markup is an SVG fragment: injected into HTML the parser would make an
     XHTML `G` of it and every self-closing `<rect/>` would swallow the text that
     follows. The frame stroke sits on the edge of the box, so the viewport must
     not clip it. */
  .st-diagramArchimate-svg svg, .st-diagramErd-svg svg { display: block; overflow: visible; }
</style>
