<script lang="ts">
  import Viewer from "@sentropic/design-system-citation-svelte/CitedSourceViewer.svelte";
  import { locale } from "$lib/locale.svelte";
  const fr = $derived(locale.value === "fr");
  const passages = $derived(fr
    ? ["Première hirondelle le 14 avril.", "Six nids sous le pont.", "Deux jeunes ont quitté le nid."]
    : ["First swallow on April 14.", "Six nests under the bridge.", "Two young birds left the nest."]);
  const refs = $derived(passages.map(excerpt => ({ rawRef: "river-04.md", excerpt })));
  const text = $derived([fr ? "# Inventaire des hirondelles" : "# Swallow survey", ...passages.slice(0, 2)].join("\n\n"));
</script>

<svelte:head><title>CitedSourceViewer · Svelte</title></svelte:head>
<article class="st-citation-example">
  <h1>CitedSourceViewer</h1>
  <p>{fr ? "Parcourez ce carnet avec les boutons ou les touches n et N. La troisième citation est absente du texte."
    : "Use the buttons or the n and N keys to step through this notebook. The third quote is missing from the text."}</p>
  <div class="st-citation-demo">
    <Viewer {refs} title={fr ? "Carnet de terrain" : "Field notebook"}
      labels={fr ? { kicker: "Source citée", previousCitation: "Citation précédente", nextCitation: "Citation suivante",
        citation: "Citation", doc: "Document", page: "Page", loading: "Chargement…", close: "Fermer la source",
        noSelection: "Aucune citation sélectionnée.", unavailableTitle: "Source indisponible",
        notLocatedInDoc: "Citation introuvable dans cette version du document." } : {}}
      resolveSource={async () => ({ kind: "markdown", text })} />
  </div>
  <h2>{fr ? "Intégration Svelte" : "Svelte integration"}</h2>
  <p>{fr ? "Chargez un thème du design system. Le composant utilise ses variables CSS sans valeurs de repli. Passez les extraits dans refs et fournissez le texte Markdown ou les octets du PDF avec resolveSource."
    : "Load a design system theme. The viewer uses its CSS variables without standalone fallbacks. Pass excerpts in refs and return Markdown text or PDF bytes from resolveSource."}</p>
  <pre><code>{`import "@sentropic/design-system-themes/css/sent-tech.css";
import Viewer from "@sentropic/design-system-citation-svelte/CitedSourceViewer.svelte";
<Viewer {refs} resolveSource={async () => ({ kind: "markdown", text })} />`}</code></pre>
</article>
<style>
  .st-citation-example { max-width: 56rem; margin: auto; overflow-wrap: anywhere; line-height: var(--st-typography-field-lineHeight); }
  .st-citation-demo { margin-block: var(--st-spacing-6); border: 1px solid var(--st-semantic-border-subtle); background: var(--st-semantic-surface-default); }
  pre { white-space: pre-wrap; padding: var(--st-spacing-4); background: var(--st-semantic-surface-inverse); }
  code { font-family: var(--st-font-mono); color: var(--st-semantic-text-inverse); }
</style>
