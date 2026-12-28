<script setup lang="ts">
import { classNames } from './classNames.js';

export type IconButtonSize = 'sm' | 'md' | 'lg';
export type IconButtonVariant = 'secondary' | 'danger' | 'ghost';

/**
 * Icon-only button primitive requiring an accessible `aria-label` and providing
 * a >= 44 x 44 px hit area at every visual size (`sm`, `md`, `lg`). Keep at
 * least a `0.75rem` (12 px) gap between adjacent `sm` buttons in compact groups
 * so hit targets do not overlap. For secondary and repeated UI actions
 * (icon-first rule), prefer {@link LabelledIconButton} so the tooltip and
 * accessible name stay paired.
 */
export type IconButtonProps = {
  [key: `data-${string}`]: unknown;
  href?: string;
  size?: IconButtonSize;
  variant?: IconButtonVariant;
  type?: 'button' | 'submit' | 'reset';
  disabled?: boolean;
  class?: string;
};

defineOptions({ name: 'IconButton', inheritAttrs: false });
const props = withDefaults(defineProps<IconButtonProps>(), {
  size: 'md', variant: 'ghost', type: 'button', disabled: false, class: undefined,
});
defineSlots<{ "default"?: () => unknown }>();
const classes = () => classNames('st-iconButton', `st-iconButton--${props.size}`, `st-iconButton--${props.variant}`, props.class);
</script>

<template>
  <a v-if="props.href !== undefined && !props.disabled" v-bind="$attrs" :href="props.href" :class="[classes(), 'st-iconLink']"><slot /></a>
  <button v-else v-bind="$attrs" :class="classes()" :type="props.type" :disabled="props.disabled"><slot /></button>
</template>
