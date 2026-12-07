<script setup lang="ts">
import Icon from './Icon.vue';
import type { IconName } from './icon-data.js';
import { classNames } from './classNames.js';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';
export type ButtonSize = 'sm' | 'md' | 'lg';

export type ButtonProps = {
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
</script>

<template>
  <button v-bind="{ ...($attrs), class: (classNames('st-button', `st-button--${props.variant}`, `st-button--${props.size}`, props.class)) }" :type="props.type" :disabled="props.disabled" ><Icon v-if="props.icon" :name="props.icon" /><slot /></button>
</template>
