<script setup lang="ts">
import { onUnmounted, shallowRef, useId, watch } from "vue";
import { createStudioView, type StudioProps } from "@sentropic/graph/studio";
import "@sentropic/graph/studio.css";
import AppShell from "../AppShell.vue";
import AppChrome from "../AppChrome.vue";
import Drawer from "../Drawer.vue";
import Widget from "./Widget.vue";
import Center from "./Center.vue";

/** @attrs none Only the shared Studio props cross this boundary. */
defineOptions({ inheritAttrs: false });
const props = defineProps<StudioProps & { part: string }>();
const id = useId();
// Snapshot props at creation and on every update (like the Svelte Root
// effect): the controller compares dataset/state by reference against the
// previous snapshot, which a live reactive props proxy can never satisfy
// after a dataset swap — it would read back the already-new dataset.
const view = createStudioView({ ...props }, props.part);
const page = shallowRef(view.snapshot);
const remove = view.subscribe((next: typeof page.value) => { page.value = next; });
watch(() => ({ ...props }), () => view.controller.update({ ...props }));
onUnmounted(() => { remove(); view.destroy(); });
</script>

<template>
  <div class="st-studio" :data-view="page.model.state.activeView">
    <Widget v-if="props.part !== 'OntologyStudio'" :w="page.part" :view="view" :host="props" />
    <template v-else>
      <div v-if="props.embedded" class="st-studio__embed">
        <div class="st-studio__top">
          <strong>{{ props.dataset.label }}</strong>
          <Widget :w="page.header" :view="view" :host="props" />
        </div>
        <div class="st-studio__panes">
          <aside :aria-label="page.leftLabel" class="st-studio__pane">
            <Widget :w="page.left" :view="view" :host="props" />
          </aside>
          <Center :page="page" :view="view" :host="props" />
          <aside :aria-label="page.rightLabel" class="st-studio__pane">
            <Widget :w="page.right" :view="view" :host="props" />
          </aside>
        </div>
      </div>
      <AppShell v-else variant="workspace" :main-id="id" :navigation-label="page.leftLabel" :context-label="page.rightLabel">
        <template #topChrome>
          <AppChrome :brand-name="page.title" :product-name="props.dataset.label" />
          <Widget :w="page.header" :view="view" :host="props" />
        </template>
        <template #navigationPanel><Widget :w="page.left" :view="view" :host="props" /></template>
        <template #main><Center :page="page" :view="view" :host="props" /></template>
        <template #contextPanel><Widget :w="page.right" :view="view" :host="props" /></template>
      </AppShell>
      <Drawer v-if="page.drawer" open :placement="page.drawer" @close="page.close"
        :title="page.drawer === 'left' ? page.leftLabel : page.rightLabel">
        <Widget :w="page[page.drawer]" :view="view" :host="props" />
      </Drawer>
    </template>
  </div>
</template>
