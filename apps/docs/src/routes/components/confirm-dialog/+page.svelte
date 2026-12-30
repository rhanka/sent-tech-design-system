<script lang="ts">
  import { locale } from "$lib/locale.svelte";
  import Example from "./Example.svelte";

  const fr = $derived(locale.value === "fr");
</script>

<div class="docs-page">
  <section class="docs-hero">
    <h1>ConfirmDialog</h1>
    <p>{fr
      ? "Demande une confirmation avant une action et explique ce qui va se passer."
      : "Ask for confirmation before an action and explain what will happen."}</p>
  </section>

  <section class="docs-section">
    <h2>{fr ? "Exemple interactif" : "Interactive example"}</h2>
    <p>{fr
      ? "L’archivage réussit. La première tentative de suppression simule une erreur. Validez de nouveau pour réessayer."
      : "Archiving succeeds. The first deletion attempt simulates an error. Confirm again to retry."}</p>
    <Example locale={locale.value} />
  </section>

  <section class="docs-section">
    <h2>{fr ? "Règle de confirmation" : "Confirmation rule"}</h2>
    <p>{fr
      ? "Placez l’action positive à gauche et l’action négative à droite. ConfirmDialog affiche « Valider » et « Annuler » en français, et « Confirm » et « Cancel » en anglais. Chaque bouton contient un mot, en texte seul, sans icône. Expliquez la conséquence dans le corps du dialogue."
      : "Put the positive action on the left and the negative action on the right. ConfirmDialog uses “Valider” and “Annuler” in French, and “Confirm” and “Cancel” in English. Use one word of plain text per button, with no icon. Explain the consequence in the dialog body."}</p>
    <p>{fr
      ? "À l’ouverture, le focus va sur « Annuler » pour les deux valeurs de tone. La touche Entrée agit sur le bouton qui a le focus."
      : "On open, focus goes to Cancel for both tones. Enter acts on the focused button."}</p>
    <p>{fr
      ? "Un message simple utilise un seul bouton « Fermer ». La navigation Précédent et Suivant d’un assistant suit ses propres règles."
      : "Use a single “Fermer” button for a plain message (“Close” in English). This rule does not apply to Back and Next in a wizard."}</p>
  </section>

  <section class="docs-section">
    <h2>API</h2>
    <dl>
      <dt><code>open</code>, <code>title</code></dt>
      <dd>{fr ? "L’application contrôle l’ouverture et fournit le titre." : "The application controls visibility and supplies the title."}</dd>
      <dt><code>icon</code>, <code>children</code></dt>
      <dd>{fr ? "Nom facultatif d’une icône du design system au-dessus du titre. Placez la conséquence dans le contenu du dialogue." : "Optional design-system icon name above the title. Supply the consequence as the dialog content."}</dd>
      <dt><code>tone</code></dt>
      <dd>{fr ? "Le bouton de validation utilise le style principal avec default et le style de danger avec danger." : "The Confirm button uses the primary style with default and the danger style with danger."}</dd>
      <dt><code>busy</code>, <code>error</code></dt>
      <dd>{fr ? "busy bloque les actions et la fermeture, même si une erreur est affichée. Remettez busy à false pour permettre une nouvelle tentative." : "busy blocks actions and dismissal even while an error is visible. Set busy to false to allow a retry."}</dd>
      <dt><code>locale</code></dt>
      <dd>{fr ? "fr-FR par défaut. Les locales commençant par fr utilisent le français." : "Defaults to fr-FR. Locales starting with fr use French."}</dd>
      <dt><code>onConfirm</code>, <code>onCancel</code></dt>
      <dd>{fr ? "Vue et Angular émettent confirm et cancel. Échap, le fond et le bouton de fermeture déclenchent l’annulation." : "Vue and Angular emit confirm and cancel. Escape, the backdrop, and the close button all cancel."}</dd>
    </dl>
  </section>
</div>
