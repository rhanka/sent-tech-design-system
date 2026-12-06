<script setup lang="ts">
import { computed } from 'vue';
import DiagramErdNode from './DiagramErdNode.vue';
import DiagramProcessNode from './DiagramProcessNode.vue';
import DiagramCard from './DiagramCard.vue';
import DiagramZone from './DiagramZone.vue';
import { projectCardProps, projectZoneProps, type DiagramGlyphPaths, type CardLineMeasure } from '@sentropic/diagram-canvas/diagramCardModel';
import { type SceneNodeModel } from '@sentropic/diagram-canvas/diagramSceneModel';
const props = defineProps<{ node: SceneNodeModel; measure: CardLineMeasure; containerPadding?: number; completeText?: boolean; hideToggle?: boolean; expand: (title: string) => string; collapse: (title: string) => string; resolveGlyph?: (name: string) => DiagramGlyphPaths | undefined; select: () => void; toggle: () => void }>();
const context = computed(() => ({ entityId: props.node.entity, ...(props.resolveGlyph === undefined ? {} : { resolveGlyph: props.resolveGlyph }) }));
const card = computed(() => {
  if (props.node.kind !== 'card') return undefined;
  const projected = projectCardProps(props.node.presentation, context.value);
  return projected.kind === 'card'
    ? { ...projected, props: { ...projected.props, ...(props.node.tone === undefined ? {} : { tone: props.node.tone }), ...(props.node.tonePaint === undefined ? {} : { tonePaint: props.node.tonePaint }) } }
    : projected;
});
const zone = computed(() => {
  const node = props.node;
  if (node.kind !== 'zone') return undefined;
  const title = node.presentation?.text.title ?? '';
  const projected = projectZoneProps(node.presentation, { ...context.value, containerPadding: props.containerPadding, collapsed: node.collapsed,
    ...(props.hideToggle ? {} : { toggleLabel: node.collapsed ? props.expand(title) : props.collapse(title) }),
    width: node.rect.width, height: node.rect.height });
  return projected.kind === 'zone'
    ? { ...projected, props: { ...projected.props, ...(node.tone === undefined ? {} : { tone: node.tone }), ...(node.tonePaint === undefined ? {} : { tonePaint: node.tonePaint }) } }
    : projected;
});
</script>
<template>
  <DiagramErdNode v-if="node.kind === 'erd' && node.erd" :node="node" :expand="expand" :collapse="collapse" :toggle="toggle" />
  <DiagramProcessNode v-else-if="node.kind === 'process' && node.processBox" :node="node" />
  <DiagramCard v-else-if="card?.kind === 'card'" v-bind="card.props" :complete-text="completeText" :measure="measure" @select="select" />
  <template v-else-if="zone?.kind === 'zone'">
    <DiagramZone v-bind="zone.props" :complete-text="completeText" :measure="measure" @select="select" @toggle="toggle" />
  </template>
  <div v-else class="st-diagramSceneFigure-label" :data-entity="node.entity">{{ node.text }}</div>
</template>
