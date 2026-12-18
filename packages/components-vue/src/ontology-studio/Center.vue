<script setup lang="ts">
import type { StudioView, StudioProps } from "@sentropic/graph/studio";
import Widget from "./Widget.vue";
/** @attrs none Only the shared Studio props cross this boundary. */
defineOptions({ inheritAttrs: false });
defineProps<{ page: StudioView["snapshot"]; view: StudioView; host: StudioProps }>();
</script>
<template>
  <div class="st-studio__main">
    <div :inert="!!page.model.state.source"><Widget :w="page.main" :view="view" :host="host" /></div>
    <Widget v-if="page.model.state.source" :key="page.model.state.source.id" :w="{ kind: 'source' }"
      :view="view" :host="host" />
  </div>
</template>
