<script setup lang="ts">
import { computed } from "vue";
import { connectorDashPaint, linkLegendBoxStyle, linkLegendSwatchGeometry, type SceneLinkLegend } from "./diagramSceneModel.js";

const props = defineProps<{ legend: SceneLinkLegend; metrics: Record<string, number>; opacity?: number | undefined }>();
const legendEntries = computed(() => props.legend.entries.map(entry => ({
    entry,
    swatch: linkLegendSwatchGeometry(entry, props.metrics),
})));
</script>

<template>
  <aside class="st-diagramSceneFigure-legend" :aria-label="legend.title" data-scene-legend="" :data-legend-anchor="legend.anchor"
    :style="linkLegendBoxStyle(legend, opacity)">
    <details open>
      <summary class="st-diagramSceneFigure-legendTitle" :aria-label="legend.title">
        <span>{{ legend.title }}</span>
        <svg width="22" height="22" viewBox="0 0 22 22" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
          <path d="M2 5h4m3 0h11M2 11h4m3 0h11M2 17h4m3 0h11" />
        </svg>
      </summary>
      <ul class="st-diagramSceneFigure-legendList">
        <li v-for="{ entry, swatch } in legendEntries" :key="entry.key" class="st-diagramSceneFigure-legendItem" :data-legend-style="entry.key" :data-edge-stroke="entry.strokeStyle" :data-edge-arrowhead="entry.arrowhead" :data-edge-emphasis="entry.emphasis">
          <svg class="st-diagramSceneFigure-legendSwatch" :viewBox="swatch.viewBox" aria-hidden="true">
            <path :data-legend-swatch="entry.key" :d="swatch.linePath" fill="none" :stroke="swatch.stroke" :stroke-width="swatch.strokeWidth" :stroke-dasharray="swatch.dashArray" :style="connectorDashPaint(entry.strokeStyle)" />
            <path v-if="swatch.arrowPath !== undefined" :d="swatch.arrowPath" :fill="swatch.arrowFill" :stroke="swatch.arrowStroke" :stroke-width="swatch.arrowStrokeWidth" />
          </svg>
          <span class="st-diagramSceneFigure-legendLabel">{{ entry.label }}</span>
        </li>
        <li v-for="mark in legend.entityMarks ?? []" :key="mark.kind" class="st-diagramSceneFigure-legendItem" :data-legend-mark="mark.kind">
          <svg class="st-diagramSceneFigure-legendSwatch" :viewBox="`0 0 ${legend.swatchWidth} ${legend.swatchHeight}`" aria-hidden="true">
            <rect v-if="mark.kind === 'proposed'" x="10" y="1" width="24" height="14" rx="4" fill="none" stroke="var(--st-semantic-border-strong, #64748b)" stroke-width="1.5" stroke-dasharray="4 3" />
            <template v-else>
              <rect x="12" y="1" width="20" height="14" rx="3" fill="var(--st-semantic-surface-subtle, #f8fafc)" stroke="var(--st-semantic-border-strong, #64748b)" stroke-width="1.5" />
              <path d="M19 9h6m-3-3v6" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" />
            </template>
          </svg>
          <span class="st-diagramSceneFigure-legendLabel">{{ mark.label }}</span>
        </li>
      </ul>
    </details>
  </aside>
</template>
