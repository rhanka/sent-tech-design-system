<script lang="ts">
  import type { Snippet } from "svelte";
  import {
    compileTheme,
    sentTechTheme,
    validateTenantTheme,
    type TenantTheme
  } from "@sentropic/design-system-themes";

  type ThemeProviderProps = {
    theme?: TenantTheme;
    namespace?: string;
    children?: Snippet;
  };

  let { theme = sentTechTheme, namespace = "st", children }: ThemeProviderProps = $props();

  // Themes arrive as JSON from apps, so values are untrusted: validate BEFORE
  // injecting compiled CSS through {@html …}. An invalid theme renders without
  // a style element instead of injecting unchecked CSS. compileTheme itself
  // re-validates and refuses any </style breakout as defence in depth.
  let validation = $derived(validateTenantTheme(theme));
  let validId = $derived(validation.ok ? validation.theme.id : null);
  let css = $derived(
    validation.ok
      ? compileTheme(validation.theme, { selector: `[data-st-theme="${validation.theme.id}"]`, namespace })
      : ""
  );
</script>

<svelte:head>
  {#if validId}
    {@html `<style data-st-theme-provider="${validId}">${css}</style>`}
  {/if}
</svelte:head>

<div data-st-theme={theme.id}>
  {@render children?.()}
</div>
