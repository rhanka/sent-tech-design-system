<script lang="ts">
  import { onDestroy, type Snippet } from "svelte";
  import { LoginScreen } from "@sentropic/design-system-svelte";
  import { locale } from "$lib/locale.svelte";

  let { brand }: { brand?: Snippet } = $props();
  const fr = $derived(locale.value === "fr");
  let action = $state("");
  let busy = $state(false);
  let failed = $state(false);
  let timer: ReturnType<typeof setTimeout>;

  function showAction(name: string) {
    failed = false;
    action = name;
  }

  function demonstratePasskey() {
    showAction("");
    busy = true;
    timer = setTimeout(() => {
      busy = false;
      failed = true;
    }, 1500);
  }

  onDestroy(() => clearTimeout(timer));
</script>

<LoginScreen
  {brand}
  locale={locale.value}
  {busy}
  error={failed ? (fr ? "Démo · Connexion annulée. Réessayez." : "Demo · Sign-in cancelled. Try again.") : ""}
  onPasskey={demonstratePasskey}
  onLostDevice={() => showAction(fr ? "Récupération" : "Recovery")}
  onRegister={() => showAction(fr ? "Inscription" : "Registration")}
  onProvider={(id) => showAction(id)}
/>
<div role="status">{action ? (fr ? "Démonstration · " : "Demo · ") + action : ""}</div>

<style>
  [role="status"] {
    text-align: center;
    color: var(--st-semantic-text-secondary);
  }
</style>
