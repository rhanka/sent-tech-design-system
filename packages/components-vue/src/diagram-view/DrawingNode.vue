<script setup lang="ts">
import type { Shape } from "@sentropic/diagram-canvas/views/host";
defineProps<{ shape: Shape }>();
</script>

<template>
  <component :is="shape.tag" v-bind="shape.attrs">
    <template v-if="shape.content !== undefined">{{ shape.content }}</template>
    <DrawingNode v-for="(child, i) in shape.children" :key="i" :shape="child" />
  </component>
</template>
