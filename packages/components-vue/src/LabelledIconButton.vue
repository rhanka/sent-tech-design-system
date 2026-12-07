<script setup lang="ts">
import { computed, watch } from 'vue';
import Icon from './Icon.vue';
import IconButton from './IconButton.vue';
import Tooltip from './Tooltip.vue';
import type { IconName } from './icon-data.js';

/**
 * Icon-first action button: secondary and repeated actions use
 * LabelledIconButton (icon + tooltip + accessible name, never icon-only
 * without a name); the single primary action of a surface pairs a leading
 * icon (`Button` with `icon`) with a visible text label; state labels stay
 * textual.
 */
export type LabelledIconButtonProps = {
  /** Hover/focus label and accessible name. */
  label: string;
  icon: IconName;
  size?: 'sm' | 'md' | 'lg';
  variant?: 'ghost' | 'secondary' | 'danger';
  disabled?: boolean;
  tooltipPlacement?: 'top' | 'bottom';
  /** Compatibility spelling for the Svelte click callback. */
  onclick?: (event: MouseEvent) => void;
  class?: string;
  pressed?: boolean;
  ariaKeyshortcuts?: string;
  tooltipContent?: string;
};

defineOptions({ name: 'LabelledIconButton', inheritAttrs: false });
const props = withDefaults(defineProps<LabelledIconButtonProps>(), {
  size: 'md', variant: 'ghost', disabled: false, tooltipPlacement: 'top', pressed: undefined,
});
const emit = defineEmits<{ click: [event: MouseEvent] }>();
declare const process: { env?: Record<string, string | undefined> } | undefined;
watch(
  () => props.label,
  (value) => {
    if (typeof value !== 'string' || value.trim().length === 0) {
      if (typeof process === 'undefined' || process.env?.NODE_ENV !== 'production') {
        console.warn('[LabelledIconButton] `label` must be a non-empty string (accessible name and tooltip require text).');
      }
    }
  },
  { immediate: true },
);
const resolvedTooltipContent = computed(() => (props.tooltipContent?.trim() ? props.tooltipContent : props.label));
function clicked(event: MouseEvent) {
  props.onclick?.(event);
  emit('click', event);
}
</script>

<template>
  <Tooltip :content="resolvedTooltipContent" :placement="props.tooltipPlacement" :class="props.class">
    <IconButton v-bind="$attrs" :aria-label="props.label" :size="props.size" :variant="props.variant" :disabled="props.disabled" :aria-pressed="props.pressed" :aria-keyshortcuts="props.ariaKeyshortcuts" @click="clicked">
      <Icon :name="props.icon" />
    </IconButton>
  </Tooltip>
</template>
