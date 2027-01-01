<script setup lang="ts">
import { useAttrs } from "vue";
import type { StudioProps } from "@sentropic/graph/studio";
import Root from "./Root.vue";
/** @attrs none Only the shared Studio props cross this boundary. */
defineOptions({ inheritAttrs: false });
const props = defineProps<StudioProps>();
// Forward any Studio prop the compiled prop types have not picked up yet
// (e.g. load/models against a stale graph type build) instead of dropping it.
const attrs = useAttrs();
</script>

<template>
  <Root :key="props.dataset.id" v-bind="{ ...attrs, ...props }" part="OntologyStudio" />
</template>
