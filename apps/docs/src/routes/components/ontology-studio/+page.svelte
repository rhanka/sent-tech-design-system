<script lang="ts">
  import { base } from "$app/paths";
  import { locale } from "$lib/locale.svelte";
  import manifest from "$lib/studio/manifest.json";
  const fr = $derived(locale.value === "fr");
  const usage = 'import { OntologyStudio } from "@sentropic/design-system-svelte/ontology-studio";';
</script>

<svelte:head><title>OntologyStudio · Sentropic</title></svelte:head>
<article>
  <h1>OntologyStudio</h1>
  <p>{fr ? "Comparez les 31 correspondances proposées, puis ouvrez une entité pour retrouver ses sources."
    : "Compare 31 proposed matches, then open an entity to inspect its sources."}</p>
  <a href={base + "/studio"}>{fr ? "Ouvrir le studio" : "Open Studio"} →</a>
  <h2>{fr ? "Intégration en lecture seule" : "Read-only embedding"}</h2>
  <pre><code>{usage}
{'<OntologyStudio {dataset} {state} {onIntent} {renderSource} embedded />'}</code></pre>
  <p>{fr ? "Remplacez svelte par vue ou preact dans le chemin du module. Preact accepte aussi des signaux."
    : "Use vue or preact in place of svelte in the import path. Preact also accepts signals."}</p>
  <p><code>dataset</code> {fr ? "fournit le graphe, la scène, la taxonomie et les candidats." :
    "supplies the graph, scene, taxonomy and queue."} <code>onIntent(event, next)</code>
    {fr ? "renvoie le prochain état contrôlé. Le lecteur ne permet aucune modification des données." :
    "returns the next controlled state. The reader has no permission to change the dataset."}</p>
  <p>{fr ? "Les réglages du graphe font partie de GraphViewer. SelectionPanel est un alias de StudioInspector. Chaque module autonome a son propre contrôleur. Pour les synchroniser, transmettez le même état à tous après chaque appel à onIntent."
    : "GraphViewer includes the graph settings. SelectionPanel is an alias for StudioInspector. Each standalone part has its own controller. To keep parts in sync, pass the same state to all of them after each onIntent call."}</p>
  <p><code>renderSource(element, context)</code> {fr ? "monte le lecteur de citations et renvoie une fonction de nettoyage."
    : "mounts the citation viewer and returns a cleanup function."}</p>
  <h2>{fr ? "Clavier et réinitialisation" : "Keyboard and reset"}</h2>
  <p>{fr ? "Tab parcourt les commandes. Entrée ouvre une entité. Sur le graphe, Ctrl+Maj+X change le moteur de rendu. Échap ferme la source. Rechargez la page pour effacer la sélection."
    : "Tab moves between controls. Enter opens an entity. With graph focus, Ctrl+Shift+X switches renderer. Escape closes a source. Reload to reset the selection."}</p>
  <p>{fr ? "Le jeu public contient les extraits, sans fichiers originaux ni index de recherche." :
    "The public bundle contains excerpts. Original documents and the retrieval index are unavailable."}</p>
  <a href={`https://github.com/${manifest.repository}/tree/${manifest.tag}`}>Mystery Sagas · {manifest.tag}</a>
  <p><a href={base + "/components/ontology-explorer"}>OntologyExplorer</a> ·
    <a href={base + "/components/force-graph"}>ForceGraph</a></p>
</article>

<style>
  article { max-width: 48rem; margin: auto; padding: var(--st-spacing-5); }
  pre { overflow: auto; padding: var(--st-spacing-4); background: var(--st-semantic-surface-subtle); }
</style>
