<script>
  import IconButton from "../../packages/components-svelte/src/lib/IconButton.svelte";
  import Moon from "../../packages/components-svelte/src/lib/lucide/moon.svelte";
  import Sun from "../../packages/components-svelte/src/lib/lucide/sun.svelte";

  let { french, touch } = $props();
  let dark = $state(false);
  const label = $derived(dark ? (french ? "Mode clair" : "Light mode") : (french ? "Mode sombre" : "Dark mode"));

  function toggle() {
    dark = !dark;
    document.documentElement.dataset.colorMode = dark ? "dark" : "light";
  }
</script>

<IconButton aria-label={label} size={touch ? "touch" : "md"} variant="secondary" onclick={toggle}>
  {#if dark}<Sun size={18} aria-hidden="true" />{:else}<Moon size={18} aria-hidden="true" />{/if}
</IconButton>
