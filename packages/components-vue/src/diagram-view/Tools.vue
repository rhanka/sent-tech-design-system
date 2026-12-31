<script setup lang="ts">
import type { ToolPanel } from "@sentropic/diagram-canvas/editor/controller";
import "@sentropic/diagram-canvas/editor/controls.css";
import Input from "../Input.vue";
import Select from "../Select.vue";
import ToolAction from "./ToolAction.vue";
defineProps<{ panel: ToolPanel }>();
</script>

<template>
  <section class="st-diagramView-panel" :aria-label="panel.label" @keydown="panel.key">
    <ToolAction :action="panel.save" />
    <div class="st-diagramView-tools">
      <div><ToolAction v-for="action in panel.modes" :key="action.id" :action="action" /></div>
      <div><ToolAction v-for="action in panel.history" :key="action.id" :action="action" /></div>
    </div>
    <div class="st-diagramView-inspector" :data-folded="!panel.disclosure.expanded">
      <div class="st-diagramView-status">
        <span role="status">{{ panel.status }}</span>
        <ToolAction v-if="!panel.confirm" :action="panel.disclosure" />
      </div>
      <div v-if="panel.refusal" class="st-diagramTools__refusal" role="alert">{{ panel.refusal }}</div>
      <div class="st-diagramView-fields" :data-empty="panel.empty">
        <div v-for="field in panel.fields" :key="field.id" :data-field="field.id">
          <Select v-if="field.options" :label="field.label" :model-value="field.value" :options="field.options" @update:model-value="field.set" />
          <Input v-else :label="field.label" :model-value="field.value" @update:model-value="field.set" />
          <ToolAction v-if="field.action" :action="field.action" />
        </div>
        <div v-if="panel.hint" class="st-diagramView-hint">{{ panel.hint }}</div>
        <div v-if="panel.actions.length" class="st-diagramView-actions">
          <ToolAction v-for="action in panel.actions" :key="action.id" :action="action" />
        </div>
      </div>
    </div>
  </section>
</template>
