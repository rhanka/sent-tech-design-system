<script setup lang="ts">
import { computed, onUnmounted, shallowRef, useAttrs, useId, watch } from "vue";
import { createStudioView, type StudioProps } from "@sentropic/graph/studio";
import "@sentropic/graph/studio.css";
import AppShell from "../AppShell.vue";
import AppChrome from "../AppChrome.vue";
import Drawer from "../Drawer.vue";
import Select from "../Select.vue";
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
const attrs = useAttrs();
// Fallback for Studio props not yet in the compiled prop types (see
// OntologyStudio.vue): attrs carry them when props does not.
const hostProps = computed<StudioProps & { part: string }>(() => ({ ...attrs, ...props } as any));
const models = computed(() => props.models ?? (attrs.models as StudioProps["models"]));
const load = computed(() => props.load ?? (attrs.load as StudioProps["load"]));
const view = createStudioView({ ...attrs, ...props }, props.part);
const page = shallowRef(view.snapshot);
const remove = view.subscribe((next: typeof page.value) => { page.value = next; });
watch(() => hostProps.value, (next) => view.controller.update({ ...next }));
onUnmounted(() => { remove(); view.destroy(); });

const t = (en: string, fr = en) =>
  props.labels?.[en] ?? (props.locale === "fr" ? fr : en);
const isLoading = computed(() => load.value === "loading");
const hasLoadError = computed(
  () => typeof load.value === "object" && load.value !== null && "error" in load.value,
);
const loadError = computed(() =>
  hasLoadError.value ? (load.value as { error: string }).error : "",
);
const showLoadState = computed(() => isLoading.value || hasLoadError.value);

function formatModelOption(item: { id: string; label: string; nodeCount?: number }) {
  if (item.nodeCount == null) return item.label;
  const unit = item.nodeCount === 1 ? t("node", "nœud") : t("nodes", "nœuds");
  return `${item.label} — ${item.nodeCount} ${unit}`;
}
const modelOptions = computed(() =>
  (models.value?.items ?? []).map((item) => ({
    value: item.id,
    label: formatModelOption(item),
  })),
);
function selectModel(value: string) {
  models.value?.select(value);
}
</script>

<template>
  <div class="st-studio" :data-view="page.model.state.activeView">
    <Widget v-if="props.part !== 'OntologyStudio'" :w="page.part" :view="view" :host="hostProps" />
    <template v-else>
      <div v-if="props.embedded" class="st-studio__embed">
        <div class="st-studio__top">
          <strong>{{ props.dataset.label }}</strong>
          <div v-if="models && models.items.length > 1" class="st-studio__model">
            <Select size="sm" class="st-studio__model-select" :label="t('Model', 'Modèle')"
              :aria-label="t('Model', 'Modèle')" :model-value="props.dataset.modelId ?? ''"
              :disabled="models.pending" :options="modelOptions"
              @update:model-value="selectModel" />
          </div>
          <Widget :w="page.header" :view="view" :host="hostProps" />
        </div>
        <section v-if="isLoading" class="st-studio__state st-studio__state--loading" role="status" aria-live="polite">
          <p class="st-studio__state-kicker">{{ t("Loading", "Chargement") }}</p>
          <h2 class="st-studio__state-title">{{ t("Fetching knowledge graph…", "Chargement du graphe de connaissances…") }}</h2>
        </section>
        <section v-else-if="hasLoadError" class="st-studio__state st-studio__state--error" role="alert">
          <p class="st-studio__state-kicker">{{ t("Error", "Erreur") }}</p>
          <h2 class="st-studio__state-title">{{ t("Could not load graph", "Impossible de charger le graphe") }}</h2>
          <p v-if="loadError" class="st-studio__state-detail">{{ loadError }}</p>
        </section>
        <div v-else class="st-studio__panes">
          <aside :aria-label="page.leftLabel" class="st-studio__pane">
            <Widget :w="page.left" :view="view" :host="hostProps" />
          </aside>
          <Center :page="page" :view="view" :host="hostProps" />
          <aside :aria-label="page.rightLabel" class="st-studio__pane">
            <Widget :w="page.right" :view="view" :host="hostProps" />
          </aside>
        </div>
      </div>
      <div v-else-if="showLoadState" class="st-studio__full">
        <div class="st-studio__topChrome">
          <AppChrome :brand-name="page.title" :product-name="props.dataset.label">
            <template v-if="models && models.items.length > 1" #extra-selectors>
              <div class="st-studio__model">
                <Select size="sm" class="st-studio__model-select" :label="t('Model', 'Modèle')"
                  :aria-label="t('Model', 'Modèle')" :model-value="props.dataset.modelId ?? ''"
                  :disabled="models.pending" :options="modelOptions"
                  @update:model-value="selectModel" />
              </div>
            </template>
          </AppChrome>
          <Widget :w="page.header" :view="view" :host="hostProps" />
        </div>
        <section v-if="isLoading" class="st-studio__state st-studio__state--loading" role="status" aria-live="polite">
          <p class="st-studio__state-kicker">{{ t("Loading", "Chargement") }}</p>
          <h2 class="st-studio__state-title">{{ t("Fetching knowledge graph…", "Chargement du graphe de connaissances…") }}</h2>
        </section>
        <section v-else class="st-studio__state st-studio__state--error" role="alert">
          <p class="st-studio__state-kicker">{{ t("Error", "Erreur") }}</p>
          <h2 class="st-studio__state-title">{{ t("Could not load graph", "Impossible de charger le graphe") }}</h2>
          <p v-if="loadError" class="st-studio__state-detail">{{ loadError }}</p>
        </section>
      </div>
      <AppShell v-else variant="workspace" :main-id="id" :navigation-label="page.leftLabel" :context-label="page.rightLabel">
        <template #topChrome>
          <AppChrome :brand-name="page.title" :product-name="props.dataset.label">
            <template v-if="models && models.items.length > 1" #extra-selectors>
              <div class="st-studio__model">
                <Select size="sm" class="st-studio__model-select" :label="t('Model', 'Modèle')"
                  :aria-label="t('Model', 'Modèle')" :model-value="props.dataset.modelId ?? ''"
                  :disabled="models.pending" :options="modelOptions"
                  @update:model-value="selectModel" />
              </div>
            </template>
          </AppChrome>
          <Widget :w="page.header" :view="view" :host="hostProps" />
        </template>
        <template #navigationPanel><Widget :w="page.left" :view="view" :host="hostProps" /></template>
        <template #main><Center :page="page" :view="view" :host="hostProps" /></template>
        <template #contextPanel><Widget :w="page.right" :view="view" :host="hostProps" /></template>
      </AppShell>
      <Drawer v-if="page.drawer && !showLoadState" open :placement="page.drawer" @close="page.close"
        :title="page.drawer === 'left' ? page.leftLabel : page.rightLabel">
        <Widget :w="page[page.drawer]" :view="view" :host="hostProps" />
      </Drawer>
    </template>
  </div>
</template>
