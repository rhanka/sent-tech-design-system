<script setup lang="ts">
import type { ToolPanel } from "@sentropic/diagram-canvas/editor/controller";
import Button from "../Button.vue";
import Icon from "../Icon.vue";
import IconButton from "../IconButton.vue";
import Tooltip from "../Tooltip.vue";
defineProps<{ action: ToolPanel["save"] }>();
</script>

<template>
  <span :data-action="action.id" :data-variant="action.variant">
    <Tooltip v-if="action.icon" :content="action.label">
      <IconButton :disabled="action.disabled" :variant="action.variant === 'danger' ? 'danger' : 'secondary'"
        :aria-label="action.label" :aria-pressed="action.pressed" :aria-expanded="action.expanded" @click="action.run">
        <Icon :name="action.icon" />
      </IconButton>
    </Tooltip>
    <Button v-else size="sm" :variant="action.variant" :disabled="action.disabled" @click="action.run">{{ action.label }}</Button>
  </span>
</template>
