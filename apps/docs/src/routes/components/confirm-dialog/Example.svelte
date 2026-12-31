<script lang="ts">
  import { Button, ConfirmDialog } from "@sentropic/design-system-svelte";

  let { locale = "fr" }: { locale?: string } = $props();
  const fr = $derived(locale.toLowerCase().startsWith("fr"));
  const name = "archivesducollectifdesjardinsdelariveestetduvergercommunautaire@example.com";

  let open = $state(false);
  let tone = $state<"default" | "danger">("default");
  let busy = $state(false);
  let error = $state("");
  let outcome = $state("");

  function show(nextTone: typeof tone) {
    tone = nextTone;
    outcome = "";
    error = "";
    open = true;
  }

  async function confirm() {
    const firstAttempt = !error;
    busy = true;
    error = "";
    await new Promise<void>((resolve) => setTimeout(resolve, 800));
    busy = false;
    if (tone === "danger" && firstAttempt) {
      error = fr ? "Le service est indisponible. Réessayez." : "The service is unavailable. Try again.";
      return;
    }
    open = false;
    outcome = fr ? "Action validée." : "Action confirmed.";
  }

  function cancel() {
    open = false;
    outcome = fr ? "Action annulée." : "Action cancelled.";
  }

  const title = $derived(tone === "danger"
    ? (fr ? "Supprimer le contact" : "Delete contact")
    : (fr ? "Archiver le contact" : "Archive contact"));
</script>

<div class="triggers">
  <Button onclick={() => show("default")}>{fr ? "Archiver" : "Archive"}</Button>
  <Button variant="danger" onclick={() => show("danger")}>{fr ? "Supprimer" : "Delete"}</Button>
</div>
<p role="status">{outcome}</p>

<ConfirmDialog {open} {title} icon={tone === "danger" ? "trash" : "file-check"}
  {tone} {busy} {error} {locale} onConfirm={confirm} onCancel={cancel}>
  {#if tone === "danger"}
    {fr ? "Vous supprimerez définitivement le contact" : "You will permanently delete the contact"}
  {:else}
    {fr ? "Vous déplacerez dans les archives le contact" : "You will move this contact to the archive"}
  {/if}
  <strong>{name}</strong>.
</ConfirmDialog>

<style>
  .triggers {
    display: flex;
    flex-wrap: wrap;
    gap: var(--st-spacing-2, 0.5rem);
  }
</style>
