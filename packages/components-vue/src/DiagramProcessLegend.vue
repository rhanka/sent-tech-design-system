<script setup lang="ts">
import { processLegendBoxStyle, type ProcessRoleLegend } from "./diagramSceneModel.js";

defineProps<{ legend: ProcessRoleLegend }>();
</script>

<template>
  <aside class="st-diagramSceneFigure-legend" role="region" :aria-label="legend.title" data-scene-legend="" :data-legend-anchor="legend.anchor" data-process-legend=""
    :style="processLegendBoxStyle(legend)">
    <div class="st-diagramSceneFigure-legendTitle">{{ legend.title }}</div>
    <ul class="st-diagramSceneFigure-legendList">
      <li v-for="entry in legend.entries" :key="entry.category" class="st-diagramSceneFigure-legendItem" :data-process-role="entry.category">
        <svg class="st-diagramSceneFigure-legendSwatch" :viewBox="`0 0 ${legend.swatchWidth} ${legend.swatchHeight}`" aria-hidden="true">
          <rect x="0" y="0" :width="legend.swatchWidth" :height="legend.swatchHeight" rx="4" :fill="entry.fill" :stroke="entry.stroke" stroke-width="1.5" />
        </svg>
        <span class="st-diagramSceneFigure-legendLabel">{{ entry.label }}</span>
      </li>
    </ul>
  </aside>
</template>
