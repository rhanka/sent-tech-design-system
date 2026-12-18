<script lang="ts">
  import Viewer from "@sentropic/design-system-citation-svelte/CitedSourceViewer.svelte";
  import { locale } from "$lib/locale.svelte";

  const fr = $derived(locale.value === "fr");
  const passages = $derived(fr ? [
    "La première hirondelle a été observée le 14 avril.",
    "Six nids sont occupés sous le pont de bois.",
    "Deux jeunes ont quitté le nid."
  ] : [
    "The first swallow was spotted on April 14.",
    "Six nests are occupied under the wooden bridge.",
    "Two young birds left the nest."
  ]);
  const refs = $derived(passages.map(excerpt => ({ rawRef: "river-04.md", excerpt })));
  const text = $derived([
    fr ? "# Inventaire des hirondelles" : "# Swallow survey",
    fr ? "## Rive nord" : "## North bank",
    passages[0] + (fr ? " Elle survolait les roseaux." : " It was flying over the reeds."),
    fr ? "## Passerelle" : "## Footbridge",
    passages[1] + (fr ? " Le relevé sera répété en mai." : " A second count is planned for May.")
  ].join("\n\n"));
</script>

<svelte:head><title>CitedSourceViewer · Svelte</title></svelte:head>
<article class="st-citation-example">
  <h1>CitedSourceViewer</h1>
  <p>{fr ? "Parcourez les citations de ce carnet local avec les boutons ou les touches n et N. La troisième est absente du texte."
    : "Use the buttons or the n and N keys to step through this local notebook. The third quote is missing from the text."}</p>
  <div class="st-citation-demo">
    <Viewer {refs} title={fr ? "Carnet de terrain" : "Field notebook"}
      labels={fr ? { kicker: "Source citée", previousCitation: "Citation précédente", nextCitation: "Citation suivante",
        notLocatedInDoc: "Citation introuvable dans cette version du document." } : {}}
      resolveSource={async () => ({ kind: "markdown", text })} />
  </div>
  <h2>{fr ? "Intégration Svelte" : "Svelte integration"}</h2>
  <p>{fr ? "Passez les extraits dans refs. Pour chaque référence, resolveSource renvoie le texte Markdown ou les octets du PDF."
    : "Pass excerpts in refs. For each reference, resolveSource returns Markdown text or PDF bytes."}</p>
  <pre><code>{`import Viewer from "@sentropic/design-system-citation-svelte/CitedSourceViewer.svelte";

<Viewer {refs} resolveSource={async () => ({ kind: "markdown", text })} />`}</code></pre>
</article>

<style>
  .st-citation-example { max-width: 56rem; margin: auto; overflow-wrap: anywhere; line-height: var(--st-typography-field-lineHeight); }
  .st-citation-demo { margin-block: var(--st-spacing-6); border: 1px solid var(--st-semantic-border-subtle); background: var(--st-semantic-surface-default); }
  pre { white-space: pre-wrap; padding: var(--st-spacing-4); background: var(--st-semantic-surface-inverse); }
  code { font-family: var(--st-font-mono); color: var(--st-semantic-text-inverse); }
</style>
