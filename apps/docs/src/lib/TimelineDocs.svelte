<script lang="ts">
  import "@sentropic/design-system-vue/timelines.css";
  import { base } from "$app/paths";
  import TabbedExample from "$lib/framework/TabbedExample.svelte";
  import type { NodeSpec } from "$lib/framework/examples";
  import { locale } from "$lib/locale.svelte";
  import { timelineDemo } from "$lib/timeline-demo";

  let { name }: { name: "StatusMatrixTimeline" | "SwimlaneTimeline" } = $props();

  const fr = $derived(locale.value === "fr");
  const matrix = $derived(name === "StatusMatrixTimeline");
  const data = $derived(timelineDemo(locale.value, `${base}/examples/decision-timelines`));
  const title = $derived(matrix
    ? (fr ? "Matrice des décisions" : "Decision matrix")
    : (fr ? "Chronologie par composant" : "Timeline by component")
  );
  const nodes = $derived<NodeSpec[]>([{
    comp: name,
    props: { ...data, label: title, ...(matrix ? { legend: "icon" } : {}) }
  }]);
</script>

<div class="docs-page">
  <section class="docs-hero">
    <h1>{name}</h1>
    <p>
      {#if matrix}
        {fr
          ? "Retrouvez le statut de chaque composant aux moments d’une décision. La matrice groupe les colonnes par mois et permet d’ouvrir directement le moment voulu."
          : "Find each component’s status at a given decision moment. The matrix groups columns by month and links directly to each moment."}
      {:else}
        {fr
          ? "Suivez les décisions par composant sur un axe temporel partagé. Dans un espace étroit, les couloirs s’empilent et les cartes se lisent deux par rangée."
          : "Track decisions by component on a shared time axis. In a narrow space, lanes stack and cards flow two per row."}
      {/if}
    </p>
  </section>

  <section class="docs-section">
    <h2>{title}</h2>
    <TabbedExample {nodes} frameworks={["svelte", "vue"]} />
    <h3>Moments</h3>
    <ol>
      {#each data.moments as moment (moment.id)}
        <li id={moment.id} tabindex="-1"><strong>{moment.label}</strong> — {moment.description}</li>
      {/each}
    </ol>
  </section>

  <section class="docs-section">
    <h2>API</h2>
    <dl>
      <dt><code>moments</code></dt>
      <dd>{fr
        ? "Liste chronologique de moments. Chaque moment fournit id, number, date (ISO) et label, ainsi qu’une image et sa description si nécessaire."
        : "Chronological list of moments. Each moment has an id, number, ISO date and label, with an optional image and description."}</dd>
      <dt><code>lanes</code></dt>
      <dd>{fr
        ? "Composants dans l’ordre d’affichage, identifiés par id et name. La vue à couloirs affiche aussi thumbnail, badge et validated."
        : "Components in display order, identified by id and name. The swimlane also displays thumbnail, badge and validated."}</dd>
      <dt><code>entries</code></dt>
      <dd>{fr
        ? "Associe un statut à une paire lane/moment. href remplace l’ancre par défaut, caption précise le libellé et thumbnail peut remplacer l’image du moment."
        : "Assigns a status to a lane/moment pair. href overrides the default anchor, caption supplies a shorter label, and thumbnail can override the moment image."}</dd>
      <dt><code>locale</code>, <code>label</code>, <code>caption</code></dt>
      <dd>{fr
        ? "Texte en français (par défaut) ou en anglais, nom accessible et titre visible de la figure."
        : "French (default) or English text, an accessible name and a visible figure caption."}</dd>
      {#if matrix}
        <dt><code>legend</code></dt>
        <dd>{fr
          ? "Par défaut, la légende est masquée. Utilisez true pour l’afficher sous la matrice ou \"icon\" pour la replier derrière une icône."
          : "The legend is hidden by default. Use true to display it below the matrix or \"icon\" to collapse it behind an icon."}</dd>
      {:else}
        <dt><code>variant</code>, <code>showGaps</code></dt>
        <dd>{fr
          ? "La variante timeline s’empile sous 48 rem. La variante stacked s’empile à toute largeur. Désactivez showGaps pour masquer les espaces entre les cartes."
          : "The timeline variant stacks below 48 rem. The stacked variant stacks at any width. Turn off showGaps to hide marked gaps between cards."}</dd>
      {/if}
    </dl>
  </section>

  <section class="docs-section">
    <h2>Navigation</h2>
    <p>{fr
      ? "Placez les détails du moment dans un élément dont l’identifiant correspond à moment.id. Tab et Entrée parcourent et ouvrent les liens. Lorsque la zone de défilement a le focus, utilisez les flèches horizontales, Début et Fin."
      : "Put each moment’s details in an element with the matching moment.id. Use Tab and Enter to visit links. When the scroll area has focus, use the horizontal arrow keys, Home and End."}</p>
    {#if matrix}
      <p>{fr
        ? "✓ validé, ✕ rejeté, • règle posée, ± validé en partie, · aucun statut. Les liens annoncent le statut et le moment."
        : "✓ validated, ✕ rejected, • rule stated, ± partly validated, · no status. Each link announces its status and moment."}</p>
    {/if}
  </section>
</div>
