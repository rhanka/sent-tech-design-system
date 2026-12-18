<script lang="ts">
  import type { Snippet } from "svelte";
  import { LoginScreen } from "@sentropic/design-system-svelte";
  import { locale } from "$lib/locale.svelte";

  let { brand }: { brand?: Snippet } = $props();
  const fr = $derived(locale.value === "fr");
  let action = $state("");
</script>

<LoginScreen
  {brand}
  locale={locale.value}
  onPasskey={() => action = "WebAuthn"}
  onLostDevice={() => action = fr ? "Récupération" : "Recovery"}
  onRegister={() => action = fr ? "Inscription" : "Registration"}
  onProvider={(id) => action = id}
/>
<div role="status">{action ? (fr ? "Démonstration · " : "Demo · ") + action : ""}</div>

<style>
  [role="status"] {
    text-align: center;
    color: var(--st-semantic-text-secondary);
  }
</style>
