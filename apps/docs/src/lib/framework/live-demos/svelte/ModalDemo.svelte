<!--
  Démo Svelte interactive du Modal : rendue inline par TabbedLiveExample (aucune
  île). Reproduit les deux exemples de la page Modal : dialogue simple +
  dialogue avec pied d'actions. État local, fermeture Escape/bouton via onclose.
-->
<script lang="ts">
  import { Button, Modal } from "@sentropic/design-system-svelte";
  import { locale } from "$lib/locale.svelte";

  const fr = (frText: string, enText: string) => (locale.value === "fr" ? frText : enText);

  let confirmOpen = $state(false);
  let footerOpen = $state(false);
</script>

<div class="ld-row">
  <Button aria-label={fr("Ouvrir le dialogue", "Open dialog")} onclick={() => (confirmOpen = true)}>{fr("Ouvrir", "Open dialog")}</Button>
  <Button variant="secondary" onclick={() => (footerOpen = true)}>{fr("Voir le statut", "Show status")}</Button>

  <Modal
    open={confirmOpen}
    alignment="center"
    title={fr("Aperçu du thème", "Theme preview")}
    description={fr("Le thème est disponible en aperçu.", "The theme is available to preview.")}
    closeLabel={fr("Fermer", "Close")}
    onclose={() => (confirmOpen = false)}
  >
    <p>{fr("Le contenu du modal reste neutre et fourni par l'application hôte.", "Modal content stays product-neutral and is supplied by the host application.")}</p>
  </Modal>

  <Modal
    open={footerOpen}
    alignment="center"
    title={fr("Statut du thème", "Theme status")}
    description={fr("Le thème est à jour.", "The theme is up to date.")}
    closeLabel={fr("Fermer", "Close")}
    onclose={() => (footerOpen = false)}
  >
    <p>{fr("La configuration actuelle est active.", "The current configuration is active.")}</p>
    {#snippet footer()}
      <Button onclick={() => (footerOpen = false)}>{fr("Fermer", "Close")}</Button>
    {/snippet}
  </Modal>
</div>
