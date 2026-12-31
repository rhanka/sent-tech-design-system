<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, onUpdated, ref, shallowRef } from "vue";
import { DiagramViewHost, type DiagramViewProps } from "@sentropic/diagram-canvas/views/host";
import Button from "../Button.vue";
import Icon from "../Icon.vue";
import IconButton from "../IconButton.vue";
import Tooltip from "../Tooltip.vue";
import DrawingNode from "./DrawingNode.vue";

const props = defineProps<DiagramViewProps>();
const stage = ref<HTMLDivElement>();
const revision = ref(0);
const host = new DiagramViewHost(() => revision.value++);
const Tools = shallowRef<typeof import("./Tools.vue").default>();
const edit = () => host.edit(stage.value!, async () => { Tools.value = (await import("./Tools.vue")).default; }, (callback, delay) => {
  const timer = setTimeout(callback, delay);
  return () => clearTimeout(timer);
});
const frame = computed(() => {
  void revision.value;
  return host.render(props);
});
function activate(event: MouseEvent | KeyboardEvent) {
  if (event.target instanceof Element) host.activate(stage.value!, event.target, event, "key" in event ? event.key : undefined);
}
function commit() {
  host.commit(frame.value, stage.value!, id =>
    stage.value!.querySelector<SVGElement>(`[data-card="${CSS.escape(id)}"] [data-toggle]`)?.focus());
}
let observer: ResizeObserver;
onMounted(() => {
  commit();
  observer = new ResizeObserver(() => host.resize(stage.value!));
  observer.observe(stage.value!);
});
onUpdated(commit);
onBeforeUnmount(() => { observer.disconnect(); host.dispose(); });
</script>

<template>
  <figure class="st-diagramView" :aria-label="frame.title">
    <div class="st-diagramView-controls">
      <select v-if="frame.chooser" :aria-label="frame.chooser.label" :value="frame.chooser.index"
        @change="host.chooseDiagram(($event.currentTarget as HTMLSelectElement).selectedIndex)">
        <option v-for="(name, i) in frame.chooser.names" :key="i" :value="i">{{ name }}</option>
      </select>
      <template v-if="frame.edit">
        <strong class="st-diagramView-title">{{ frame.title }}</strong>
        <div class="st-diagramView-camera">
          <Tooltip v-for="control in frame.edit.camera" :key="control.action" :content="control.label" placement="bottom">
            <IconButton variant="secondary" :aria-label="control.label" @click="host.command(stage!, control.action)">
              <Icon :name="control.icon" />
            </IconButton>
          </Tooltip>
        </div>
        <span class="st-diagramView-edit"><Button @click="edit">{{ frame.edit.label }}</Button></span>
        <component v-if="frame.panel && Tools" :is="Tools" :panel="frame.panel" />
      </template>
      <template v-else>
        <Button v-for="control in frame.controls" :key="control.action" variant="secondary" size="sm"
          :aria-label="control.label" @click="host.command(stage!, control.action)">{{ control.text }}</Button>
      </template>
    </div>
    <details v-if="frame.notes"><summary>{{ frame.notes.summary }}</summary><p>{{ frame.notes.text }}</p></details>
    <p v-if="frame.error" role="alert">{{ frame.error }}</p>
    <div ref="stage" class="st-diagramView-stage" role="region" tabindex="0" :aria-label="frame.title"
      :data-editing="frame.panel ? '' : undefined" @scroll="host.scroll()" @click="activate" @keydown="activate"
      @wheel="host.wheel(stage!, $event)" @pointerdown="host.down(stage!, $event)" @pointermove="host.move(stage!, $event)"
      @pointerup="host.up($event)" @pointercancel="host.cancel($event.pointerId)" @lostpointercapture="host.lost(stage!, $event.pointerId)">
      <svg v-if="frame.plan" v-bind="frame.plan.root.attrs">
        <DrawingNode v-for="(shape, i) in frame.plan.root.children" :key="i" :shape="shape" />
      </svg>
      <button v-for="handle in frame.panel?.handles" :key="handle.id" type="button" class="st-diagramView-handle"
        :aria-label="handle.name" :title="handle.name" :data-handle="handle.id" :data-kind="handle.kind"
        :style="{ left: handle.left + 'px', top: handle.top + 'px',
          '--st-link-handle-x': handle.dx ? handle.dx + 'px' : undefined,
          '--st-link-handle-y': handle.dy ? handle.dy + 'px' : undefined }">
        <Icon v-if="handle.kind === 'handle'" name="move" />
      </button>
      <div v-if="frame.panel" class="st-diagramView-reconnectNotice" role="alert"
        :style="{ left: frame.panel.reconnectNotice && frame.panel.reconnectNotice.left + 'px',
          top: frame.panel.reconnectNotice && frame.panel.reconnectNotice.top + 'px' }">{{ frame.panel.reconnectNotice?.message }}</div>
    </div>
    <div v-if="frame.plan?.legend?.typeKey" class="st-diagramView-legend">
      <DrawingNode :shape="frame.plan.legend.root" />
    </div>
    <details v-else-if="frame.plan?.legend" class="st-diagramView-legend" open>
      <summary>{{ frame.plan.legend.title }}</summary>
      <DrawingNode :shape="frame.plan.legend.root" />
    </details>
    <p v-if="frame.notice" role="status">{{ frame.notice }}</p>
  </figure>
</template>
