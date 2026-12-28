<script setup lang="ts">
import { useTemplateRef, watch } from 'vue';
import { buttonLabelDiagnosticsEnabled, watchButtonLabel } from './button-label.js';
import Icon from './Icon.vue';
import type { IconName } from './icon-data.js';
import { classNames } from './classNames.js';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';
export type ButtonSize = 'sm' | 'md' | 'lg';

export type ButtonProps = {
  [key: `data-${string}`]: unknown;
  variant?: ButtonVariant;
  size?: ButtonSize;
  type?: 'button' | 'submit' | 'reset';
  disabled?: boolean;
  /** Optional leading decorative DS icon (spaced via `--st-component-button-anatomy-icon-gap`). */
  icon?: IconName;
  class?: string;
};

defineOptions({ name: 'Button', inheritAttrs: false });
const props = withDefaults(defineProps<ButtonProps>(), {
  variant: 'primary', size: 'md', type: 'button', disabled: false, icon: undefined, class: undefined,
});
defineSlots<{ "default"?: () => unknown }>();

let labelRef: string | undefined;
if (buttonLabelDiagnosticsEnabled()) {
  labelRef = 'labelButton';
  watch(useTemplateRef<HTMLButtonElement>(labelRef), (button, _, onCleanup) => {
    if (button) onCleanup(watchButtonLabel(button));
  }, { flush: 'post' });
}
</script>

<template>
  <button :ref="labelRef" v-bind="{ ...($attrs), class: (classNames('st-button', `st-button--${props.variant}`, `st-button--${props.size}`, props.class)) }" :type="props.type" :disabled="props.disabled" ><Icon v-if="props.icon" :name="props.icon" /><slot /></button>
</template>
