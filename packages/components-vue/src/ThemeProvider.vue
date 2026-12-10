<script setup lang="ts">

import { computed, onBeforeUnmount, watchEffect } from 'vue';
import {
  compileTheme,
  sentTechTheme,
  validateTenantTheme,
  type TenantTheme,
} from '@sentropic/design-system-themes';
export type ThemeProviderProps = {
  theme?: TenantTheme;
  namespace?: string;
};
defineOptions({ name: 'ThemeProvider' });
const props = withDefaults(defineProps<ThemeProviderProps>(), {
  theme: () => sentTechTheme,
  namespace: 'st',
});
defineSlots<{ default?: () => unknown }>();
// Themes arrive as JSON from apps, so values are untrusted: validate before
// compiling. An invalid theme renders without a style element instead of
// throwing during render, matching the Svelte provider.
const validation = computed(() => validateTenantTheme(props.theme));
const css = computed(() =>
  validation.value.ok
    ? compileTheme(validation.value.theme, {
        selector: `[data-st-theme="${validation.value.theme.id}"]`,
        namespace: props.namespace,
      })
    : '',
);
let styleEl: HTMLStyleElement | null = null;
watchEffect(() => {
  if (!validation.value.ok) {
    if (styleEl && styleEl.parentNode) {
      styleEl.parentNode.removeChild(styleEl);
    }
    styleEl = null;
    return;
  }
  const theme = validation.value.theme;
  const selector = `style[data-st-theme-provider="${theme.id}"]`;
  const existing = document.head.querySelector<HTMLStyleElement>(selector);
  if (!existing) {
    styleEl = document.createElement('style');
    styleEl.dataset.stThemeProvider = theme.id;
    document.head.appendChild(styleEl);
  } else {
    styleEl = existing;
  }
  styleEl.textContent = css.value;
});
onBeforeUnmount(() => {
  if (styleEl && styleEl.parentNode) {
    styleEl.parentNode.removeChild(styleEl);
  }
});
</script>

<template>
  <div :data-st-theme="props.theme.id"><slot /></div>
</template>
