<script setup lang="ts">
import { computed } from "vue";
import type { StudioView, StudioProps } from "@sentropic/graph/studio";
import Button from "../Button.vue";
import Widget from "./Widget.vue";
/** @attrs none Only the shared Studio props cross this boundary. */
defineOptions({ inheritAttrs: false });
const props = defineProps<{ page: StudioView["snapshot"]; view: StudioView; host: StudioProps }>();

const t = (en: string, fr = en) =>
  props.host.labels?.[en] ?? (props.host.locale === "fr" ? fr : en);
const isLoading = computed(() => props.host.load === "loading");
const hasLoadError = computed(
  () => typeof props.host.load === "object" && props.host.load !== null && "error" in props.host.load,
);
const isEmptyWorkspace = computed(
  () =>
    !isLoading.value &&
    !hasLoadError.value &&
    props.page.model.state.activeView === "workspace" &&
    ((props.page.model as any).graphView?.scene?.nodes?.length ?? 0) === 0,
);
const hasActiveFilters = computed(() => {
  const opts = (props.page.model.state as any)?.options;
  return Boolean(
    opts?.visibility?.hidden?.length ||
      opts?.visibility?.solo?.length ||
      opts?.groupBy?.grouped?.length ||
      opts?.timeCursor != null ||
      opts?.showWeakLinks === false,
  );
});
function resetFilters() {
  const opts = (props.page.model.state as any).options;
  if (
    opts.visibility.hidden.length ||
    opts.visibility.solo.length ||
    opts.groupBy.grouped.length
  ) {
    props.page.model.dispatch({ type: "reset" });
  }
  if (opts.timeCursor != null) props.page.model.dispatch({ type: "time", value: null });
  if (!opts.showWeakLinks) props.page.model.dispatch({ type: "weak" });
}
</script>
<template>
  <div class="st-studio__main">
    <div :inert="!!page.model.state.source"><Widget :w="page.main" :view="view" :host="host" /></div>
    <div v-if="isEmptyWorkspace" class="st-studio__empty" role="status" aria-live="polite"
      :inert="!!page.model.state.source">
      <p class="st-studio__empty-title">{{ t("No nodes to display", "Aucun nœud à afficher") }}</p>
      <p class="st-studio__muted">{{ t("Adjust the filters or load a graph.", "Ajustez les filtres ou chargez un graphe.") }}</p>
      <Button v-if="hasActiveFilters" size="sm" variant="secondary" @click="resetFilters">
        {{ t("Reset filters", "Réinitialiser les filtres") }}
      </Button>
    </div>
    <Widget v-if="page.model.state.source" :key="page.model.state.source.id" :w="{ kind: 'source' }"
      :view="view" :host="host" />
  </div>
</template>
