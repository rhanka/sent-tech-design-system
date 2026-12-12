<script lang="ts">
  import type { Snippet } from "svelte";
  import {
    compileTheme,
    sentTechTheme,
    validateCompileOptions,
    validateTenantTheme,
    type CompileOptionsValidation,
    type TenantTheme
  } from "@sentropic/design-system-themes";

  type ThemeProviderProps = {
    theme?: TenantTheme;
    namespace?: string;
    children?: Snippet;
  };

  let { theme = sentTechTheme, namespace = "st", children }: ThemeProviderProps = $props();

  const rejectedOptions: CompileOptionsValidation = { ok: false, errors: ["theme rejected"] };

  // Themes arrive as JSON from apps, so values are untrusted: validate the
  // theme AND the compile options (namespace, selector) BEFORE injecting
  // compiled CSS through {@html …}. Rejection is graceful and documented: no
  // style element is rendered, any previously rendered one is dropped by the
  // {#if}, and nothing throws. compileTheme re-validates both as defence in
  // depth.
  let validation = $derived(validateTenantTheme(theme));
  let options = $derived(
    validation.ok
      ? validateCompileOptions({ selector: `[data-st-theme="${validation.theme.id}"]`, namespace })
      : rejectedOptions
  );
  let validId = $derived(validation.ok && options.ok ? validation.theme.id : null);
  let css = $derived(validation.ok && options.ok ? compileTheme(validation.theme, options.options) : "");
</script>

<svelte:head>
  {#if validId}
    {@html `<style data-st-theme-provider="${validId}">${css}</style>`}
  {/if}
</svelte:head>

<div data-st-theme={theme.id}>
  {@render children?.()}
</div>
