<script setup lang="ts">

import { computed, onBeforeUnmount, watchEffect } from 'vue';
import {
  compileTheme,
  sentTechTheme,
  validateCompileOptions,
  validateTenantTheme,
  type CompileOptionsValidation,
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
// Themes arrive as JSON from apps, so values are untrusted: validate the theme
// AND the compile options (namespace, selector) before compiling. Rejection is
// graceful and documented: no style element is injected, any previously
// installed one is removed, and nothing throws.
const validation = computed(() => validateTenantTheme(props.theme));
const options = computed<CompileOptionsValidation | null>(() => {
  const theme = validation.value;
  if (!theme.ok) return null;
  return validateCompileOptions({
    selector: `[data-st-theme="${theme.theme.id}"]`,
    namespace: props.namespace,
  });
});
const accepted = computed(() => validation.value.ok && options.value?.ok === true);
const css = computed(() => {
  const theme = validation.value;
  const checked = options.value;
  if (!theme.ok || !checked || !checked.ok) return '';
  return compileTheme(theme.theme, checked.options);
});
let styleEl: HTMLStyleElement | null = null;
watchEffect(() => {
  if (!accepted.value) {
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
