<script setup lang="ts">
import type { ToolPanel } from "@sentropic/diagram-canvas/editor/controller";
import "@sentropic/diagram-canvas/editor/controls.css";
import Input from "../Input.vue";
import Select from "../Select.vue";
import Modal from "../Modal.vue";
import Button from "../Button.vue";
import ToolAction from "./ToolAction.vue";
defineProps<{ panel: ToolPanel }>();
</script>

<template>
  <section class="st-diagramView-panel" :aria-label="panel.label" @keydown="panel.key">
    <Modal v-if="panel.deletion" open :title="panel.deletion.title" prevent-dismiss>
      <fieldset v-if="panel.deletion.choices.length" class="st-diagramView-deleteChoices" :aria-label="panel.deletion.title">
        <label v-for="choice in panel.deletion.choices" :key="choice.value">
          <input type="radio" :name="panel.deletion.group" :checked="panel.deletion.value === choice.value"
            @change="panel.deletion?.pick(choice.value)" />{{ choice.label }}
        </label>
      </fieldset>
      <div v-if="panel.deletion.warnings.length" role="note" aria-live="polite">
        <p v-for="warning in panel.deletion.warnings" :key="warning">{{ warning }}</p>
      </div>
      <template #footer>
        <span data-action="validate-delete"><Button variant="danger" :disabled="panel.deletion.disabled" @click="panel.deletion.apply">{{ panel.deletion.accept }}</Button></span>
        <span data-action="cancel-delete" data-modal-initial-focus><Button variant="secondary" @click="panel.deletion.dismiss">{{ panel.deletion.cancel }}</Button></span>
      </template>
    </Modal>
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
