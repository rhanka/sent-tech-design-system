<script setup lang="ts">
import { computed, ref, useId, watch } from 'vue';
import {
  legendIconGeometry,
  legendIconStyle,
  linkLegendBoxStyle,
  linkLegendSwatchGeometry,
  type LayoutMetrics,
  type SceneLinkLegend,
} from '@sentropic/diagram-canvas';
import { connectorDashPaint, type SceneDocument, type SceneView } from '@sentropic/diagram-canvas/diagramSceneModel';

const props = defineProps<{
  panel: SceneLinkLegend;
  metrics: Partial<LayoutMetrics>;
  document: SceneDocument;
  view?: SceneView | undefined;
  opacity?: number | undefined;
}>();
const open = ref(false);
// A tap can focus the button before its click is delivered.
let openOnPointerDown = false;
const panelId = useId();
const hasRoles = computed(() => props.panel.swatches?.some(row => row.kind === 'role') ?? false);
const icon = computed(() => legendIconGeometry(props.panel.fontSize));
const legendEntries = computed(() => props.panel.entries.map(entry => ({
  entry,
  swatch: linkLegendSwatchGeometry(entry, props.metrics),
})));
watch([() => props.document, () => props.view, () => props.panel.anchor, () => props.panel.mode], () => {
  open.value = false;
});
function onPointerDown() {
  openOnPointerDown = open.value;
}
function onClick(event: MouseEvent) {
  open.value = !(event.detail === 0 ? open.value : openOnPointerDown);
}
function onEscape(event: KeyboardEvent) {
  if (!open.value) return;
  event.stopPropagation();
  open.value = false;
}
</script>

<template>
  <div :data-scene-legend="panel.mode === 'icon' ? '' : undefined" :data-legend-anchor="panel.mode === 'icon' ? panel.anchor : undefined"
    :data-legend-mode="panel.mode === 'icon' ? panel.mode : undefined" :data-process-legend="panel.mode === 'icon' && hasRoles ? '' : undefined">
    <button v-if="panel.mode === 'icon'" type="button" class="st-diagramSceneFigure-legendButton" data-legend-icon=""
      :aria-label="panel.title" :aria-controls="panelId" :aria-expanded="open" :style="legendIconStyle(panel)"
      @pointerdown="onPointerDown" @focus="open = true" @blur="open = false" @click="onClick" @keydown.esc="onEscape">
      <svg :viewBox="`0 0 ${icon.size} ${icon.size}`" aria-hidden="true">
        <path v-for="line in icon.lines" :key="line.d" :d="line.d" fill="none" stroke="currentColor" stroke-width="2"
          :stroke-dasharray="line.dashArray" stroke-linecap="round" />
      </svg>
    </button>
    <aside v-if="panel.mode === 'expanded' || open" :id="panel.mode === 'icon' ? panelId : undefined" class="st-diagramSceneFigure-legend" role="region" :aria-label="panel.title"
      :data-scene-legend="panel.mode === 'expanded' ? '' : undefined"
      :data-legend-anchor="panel.mode === 'expanded' ? panel.anchor : undefined" :data-legend-mode="panel.mode === 'expanded' ? panel.mode : undefined"
      :data-process-legend="panel.mode === 'expanded' && hasRoles ? '' : undefined" :style="linkLegendBoxStyle(panel, opacity)">
      <div class="st-diagramSceneFigure-legendTitle">{{ panel.title }}</div>
      <ul class="st-diagramSceneFigure-legendList">
        <li v-for="{ entry, swatch } in legendEntries" :key="entry.key" class="st-diagramSceneFigure-legendItem" :data-legend-style="entry.key" :data-edge-stroke="entry.strokeStyle" :data-edge-arrowhead="entry.arrowhead" :data-edge-emphasis="entry.emphasis">
          <svg class="st-diagramSceneFigure-legendSwatch" :viewBox="swatch.viewBox" aria-hidden="true">
            <path :data-legend-swatch="entry.key" :d="swatch.linePath" fill="none" :stroke="swatch.stroke" :stroke-width="swatch.strokeWidth" :stroke-dasharray="swatch.dashArray" :style="connectorDashPaint(entry.strokeStyle)" />
            <path v-if="swatch.arrowPath !== undefined" :d="swatch.arrowPath" :fill="swatch.arrowFill" :stroke="swatch.arrowStroke" :stroke-width="swatch.arrowStrokeWidth" />
          </svg>
          <span class="st-diagramSceneFigure-legendLabel">{{ entry.label }}</span>
        </li>
        <li v-for="mark in panel.entityMarks ?? []" :key="mark.kind" class="st-diagramSceneFigure-legendItem" :data-legend-mark="mark.kind">
          <svg class="st-diagramSceneFigure-legendSwatch" :viewBox="`0 0 ${panel.swatchWidth} ${panel.swatchHeight}`" aria-hidden="true">
            <rect v-if="mark.kind === 'proposed'" x="10" y="1" width="24" height="14" rx="4" fill="none" stroke="var(--st-semantic-border-strong, #64748b)" stroke-width="1.5" stroke-dasharray="4 3" />
            <template v-else>
              <rect x="12" y="1" width="20" height="14" rx="3" fill="var(--st-semantic-surface-subtle, #f8fafc)" stroke="var(--st-semantic-border-strong, #64748b)" stroke-width="1.5" />
              <text x="22" y="12" text-anchor="middle" font-size="11" font-weight="700" fill="currentColor">+</text>
            </template>
          </svg>
          <span class="st-diagramSceneFigure-legendLabel">{{ mark.label }}</span>
        </li>
        <li v-for="row in panel.swatches ?? []" :key="row.kind + row.key" class="st-diagramSceneFigure-legendItem"
          :data-process-role="row.kind === 'role' ? row.key : undefined" :data-legend-key="row.kind === 'category' ? row.key : undefined">
          <svg class="st-diagramSceneFigure-legendSwatch" :viewBox="`0 0 ${panel.swatchWidth} ${panel.swatchHeight}`" aria-hidden="true">
            <rect x="1" y="1" :width="panel.swatchWidth - 2" :height="panel.swatchHeight - 2" rx="4" :fill="row.fill" :stroke="row.stroke" stroke-width="1.5" />
          </svg>
          <span class="st-diagramSceneFigure-legendLabel">{{ row.label }}</span>
        </li>
      </ul>
    </aside>
  </div>
</template>

<style scoped>
  .st-diagramSceneFigure-legend {
    background: var(--st-semantic-surface-raised, #fff);
    border-radius: var(--st-diagram-legend-radius, 8px);
    box-shadow: inset 0 0 0 var(--st-component-diagramZone-borderWidth, 1.5px) var(--st-semantic-border-subtle, #cbd5e1);
    box-sizing: border-box;
    color: var(--st-semantic-text-primary, #172033);
    display: flex;
    flex-direction: column;
    font-family: var(--st-component-diagramCard-fontFamily, var(--st-font-sans, Inter, system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif));
    font-size: var(--st-diagram-legend-font-size, var(--st-component-diagramScene-edgeLabelSize, var(--st-component-diagramScene-edgeLabelFontSize, 18px)));
    gap: var(--st-diagram-legend-header-gap);
    line-height: var(--st-diagram-label-line-height, var(--st-component-diagramScene-edgeLabelLineHeight, 22px));
    padding: var(--st-diagram-legend-padding);
    position: absolute;
  }
  .st-diagramSceneFigure-legendTitle {
    align-items: center;
    border-bottom: var(--st-component-diagramScene-labelBorderWidth, 1px) solid var(--st-semantic-border-subtle, #cbd5e1);
    box-sizing: border-box;
    display: flex;
    flex: none;
    font-weight: var(--st-component-diagramCard-titleFontWeight, 700);
    height: var(--st-diagram-legend-header-height);
    white-space: nowrap;
  }
  .st-diagramSceneFigure-legendList {
    display: flex;
    flex-direction: column;
    gap: var(--st-diagram-legend-row-gap);
    list-style: none;
    margin: 0;
    padding: 0;
  }
  .st-diagramSceneFigure-legendItem {
    align-items: center;
    box-sizing: border-box;
    display: flex;
    flex: none;
    gap: var(--st-diagram-legend-swatch-gap);
    height: var(--st-diagram-legend-row-height);
    white-space: nowrap;
  }
  .st-diagramSceneFigure-legendSwatch {
    flex: none;
    height: var(--st-diagram-legend-swatch-height);
    overflow: visible;
    width: var(--st-diagram-legend-swatch-width);
  }
  .st-diagramSceneFigure-legendLabel { white-space: nowrap; }

  .st-diagramSceneFigure-legendButton {
    align-items: center;
    background: var(--st-semantic-surface-raised, #fff);
    border: var(--st-component-diagramZone-borderWidth, 1.5px) solid var(--st-semantic-border-subtle, #cbd5e1);
    border-radius: var(--st-diagram-legend-radius);
    box-sizing: border-box;
    color: var(--st-semantic-text-primary, #172033);
    cursor: pointer;
    display: grid;
    padding: 0;
    place-items: center;
    position: absolute;
  }
  .st-diagramSceneFigure-legendButton:focus-visible {
    outline: var(--st-component-iconButton-focusRingWidth, 2px) solid var(--st-semantic-border-interactive, #2563eb);
    outline-offset: var(--st-component-iconButton-focusRingOffset, 2px);
  }
  .st-diagramSceneFigure-legendButton svg { width: 100%; height: 100%; }
</style>
