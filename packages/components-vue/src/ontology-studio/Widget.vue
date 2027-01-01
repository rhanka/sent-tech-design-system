<script lang="ts">
// Scroll-once key shared by every recursive Widget instance of a studio
// tree (like the Svelte Widgets component instance).
let scrolledCiteKey: string | null = null;
</script>
<script setup lang="ts">
import { onMounted, onUpdated, onBeforeUnmount, ref } from "vue";
import { renderInlineMarkdown, type StudioProps, type StudioView } from "@sentropic/graph/studio";
import { attachPart } from "@sentropic/graph/studio/canvas";
import { shapeSvgPath } from "@sentropic/graph";
import Button from "../Button.vue";
import Checkbox from "../Checkbox.vue";
import Slider from "../Slider.vue";
import Search from "../Search.vue";

/** @attrs none Only the shared Studio props cross this boundary. */
defineOptions({ inheritAttrs: false });
const props = defineProps<{ w: any; view: StudioView; host: StudioProps }>();
const target = ref<HTMLElement>();
const citeEl = ref<HTMLElement>();
let dispose: (() => void) | undefined;
// Scroll the passage opened in the source viewer into view, once per
// citeKey (owner-scoped id); closing the viewer forgets the key so
// reopening the same passage scrolls again.
function maybeScroll() {
  const w = props.w;
  const el = citeEl.value;
  if (!w?.current || !el?.isConnected || typeof el.scrollIntoView !== "function") {
    if (!props.view.snapshot.model.state.source) scrolledCiteKey = null;
    return;
  }
  const key = w.citeKey ?? `${w.owner ?? ""}#${w.citeId ?? ""}`;
  if (scrolledCiteKey === key) return;
  scrolledCiteKey = key;
  const raf = typeof requestAnimationFrame === "function"
    ? requestAnimationFrame : (fn: () => void) => setTimeout(fn, 0);
  raf(() => { if (el.isConnected) el.scrollIntoView({ block: "nearest" }); });
}
// Type glyph paint: hollow/box swatches are outline-only (no fill);
// a bold border doubles the outline stroke width.
function glyph(w: any) {
  const hollow = !!w.isBox || w.variant?.fill === "hollow" || w.variant?.fill === "none";
  const bold = w.variant?.border === "bold";
  const paint = w.color || "currentColor";
  return {
    fill: hollow ? "none" : paint,
    stroke: hollow || bold ? paint : "none",
    width: bold ? 2.8 : 1.4,
  };
}
// Native change (drag end) bubbles from the slider input to the enclosing
// element: commit once, after live input updates.
function onCommitChange(event: Event) {
  const w = props.w;
  if (w?.commit) w.commit(Number((event.target as HTMLInputElement).value));
}
onMounted(() => {
  if (target.value && ["canvas", "source", "citations"].includes(props.w.kind)) {
    dispose = attachPart(target.value, props.w.kind, props.view, props.host);
  }
  maybeScroll();
});
onUpdated(() => maybeScroll());
onBeforeUnmount(() => dispose?.());
</script>

<template>
  <template v-if="w">
    <Button v-if="w.kind === 'button'" size="sm" :variant="w.pressed ? 'primary' : 'ghost'" @click="w.run"
      :aria-label="w.title" :title="w.title" :disabled="w.disabled" :aria-pressed="w.pressed">
      <svg v-if="w.shape || w.color" width="14" height="14" viewBox="-7 -7 14 14" aria-hidden="true">
        <path :d="shapeSvgPath(w.shape || 'dot', 5)" :fill="glyph(w).fill" :stroke="glyph(w).stroke" :stroke-width="glyph(w).width" />
      </svg>
      {{ w.label }}
    </Button>
    <section v-else-if="w.kind === 'section'" class="st-studio__section">
      <Button size="sm" variant="secondary" :aria-expanded="w.expanded" @click="w.run">
        {{ w.label }}<span aria-hidden="true">{{ w.expanded ? "−" : "+" }}</span>
      </Button>
      <div v-if="w.expanded" class="st-studio__stack">
        <Widget v-for="(child,i) in w.children" :key="child.kind + (child.owner ?? i)" :w="child" :view="view" :host="host" />
      </div>
    </section>
    <Checkbox v-else-if="w.kind === 'checkbox'" :label="w.label" :model-value="w.checked"
      :disabled="w.disabled" @update:model-value="w.run" />
    <div v-else-if="w.kind === 'table'" class="st-studio__table-scroll" role="region" :aria-label="w.label" tabindex="0">
      <table class="st-studio__table">
        <caption>{{ w.label }}</caption>
        <thead><tr><th v-for="(header,i) in w.headers" :key="i" scope="col">{{ header }}</th></tr></thead>
        <tbody><tr v-for="(cells,i) in w.rows" :key="i">
          <td v-for="(cell,j) in cells" :key="j">
            <Widget v-if="cell?.kind" :w="cell" :view="view" :host="host" />
            <template v-else>{{ cell }}</template>
          </td>
        </tr></tbody>
      </table>
    </div>
    <Search v-else-if="w.kind === 'search'" size="sm" fluid :placeholder="w.label" :aria-label="w.label"
      :model-value="w.value" @update:model-value="w.run" @keydown.enter="w.submit?.()" />
    <div v-else-if="w.kind === 'slider' && w.commit" @change="onCommitChange">
      <Slider size="sm" :label="w.label" :value="w.value" :min="w.min"
        :max="w.max" :step="w.step" :disabled="w.disabled" @update:model-value="w.run" />
    </div>
    <Slider v-else-if="w.kind === 'slider'" size="sm" :label="w.label" :value="w.value" :min="w.min"
      :max="w.max" :step="w.step" :disabled="w.disabled" @update:model-value="w.run" />
    <div v-else-if="w.kind === 'canvas'" ref="target" class="st-studio__host" role="group" tabindex="0"
      :aria-label="view.snapshot.graphLabel" />
    <div v-else-if="w.kind === 'source' || (w.kind === 'citations' && host.renderCitations)"
      ref="target" :class="'st-studio__' + w.kind" role="region" aria-label="Citations" />
    <dl v-else-if="w.kind === 'properties'" class="st-studio__properties">
      <div v-for="(row,i) in w.rows" :key="i"><dt>{{ row.label }}</dt><dd>{{ row.value }}</dd></div>
    </dl>
    <h3 v-else-if="w.kind === 'heading'" class="st-studio__heading">{{ w.label }}</h3>
    <div v-else-if="w.kind === 'markdown'" class="st-studio__markdown" v-html="renderInlineMarkdown(w.label)" />
    <div v-else ref="citeEl" :class="'st-studio__' + w.kind" :role="w.kind === 'status' ? 'status' : undefined"
      :data-cite-key="w.citeKey" :data-cite-current="w.current ? 'true' : undefined"
      :aria-current="w.current ? 'true' : undefined"
      :style="{ paddingInlineStart: w.indent ? w.indent + 'rem' : undefined }">
      {{ w.label ?? "" }}
      <Widget v-for="(child,i) in w.children" :key="child.kind + (child.owner ?? i)" :w="child" :view="view" :host="host" />
    </div>
  </template>
</template>

<style scoped>
.st-studio__properties dd {
  white-space: pre-line;
}
</style>
