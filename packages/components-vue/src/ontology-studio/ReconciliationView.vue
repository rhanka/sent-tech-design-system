<script setup lang="ts">
import type { StudioProps } from "@sentropic/graph/studio";
import Root from "./Root.vue";
/** @attrs none Only the shared Studio props cross this boundary. */
defineOptions({ inheritAttrs: false });
const props = defineProps<StudioProps>();
</script>

<template>
  <Root :key="[props.dataset.id, props.dataset.modelId, props.dataset.revision].join('/')" v-bind="props" part="ReconciliationView" />
</template>
