<script setup lang="ts">
import IconButton from './IconButton.vue';
import DiagramControlGlyph from './DiagramControlGlyph.vue';
import { foldToggleStyle, type FoldToggleProps } from './diagramCardModel.js';

defineProps<FoldToggleProps>();
</script>

<template>
  <IconButton
    size="sm"
    variant="ghost"
    :class="profile && `st-diagram${profile}-toggle`"
    :style="profile && foldToggleStyle(headerHeight, side)"
    :aria-label="label"
    :aria-expanded="!collapsed"
    @click="onToggle"
  >
    <DiagramControlGlyph :plus="collapsed" size="var(--st-component-button-anatomy-density-sm-fontSize)" aria-hidden="true" />
  </IconButton>
</template>

<style>
  /* Keep the DS hit target at camera zoom without enlarging the glyph. */
  .st-diagramSceneFigure-node .st-iconButton[aria-expanded]::before {
    --hit-size: var(--st-component-iconButton-touchSize, 44px);
    min-width: max(var(--hit-size), var(--hit-size) / var(--st-diagram-zoom, 1));
    min-height: max(var(--hit-size), var(--hit-size) / var(--st-diagram-zoom, 1));
  }
</style>
