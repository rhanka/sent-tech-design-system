<script lang="ts">
  import { onMount } from "svelte";
  import { Select } from "@sentropic/design-system-svelte";
  import { StudioNavigator } from "@sentropic/design-system-svelte/ontology-studio";
  import type { NavigatorLocale, StudioCan } from "@sentropic/graph/studio/navigator";
  import { locale } from "$lib/locale.svelte";
  import type { GardenAudience, SourceChoice } from "./mount.js";

  let makeDemo = $state<typeof import("./mount.js").gardenDemo>();
  let language = $state<NavigatorLocale>();
  let audience = $state<GardenAudience>("garden");
  let source = $state<SourceChoice>("local");
  const demo = $derived(makeDemo?.(source, audience));
  const demoLocale = $derived(language ?? locale.value);
  const fr = $derived(demoLocale === "fr");
  const can: StudioCan = action => action === "open-source" ? "allowed" : "hidden";

  onMount(() => {
    let mounted = true;
    void import("./mount.js").then(module => { if (mounted) makeDemo = module.gardenDemo; });
    return () => { mounted = false; };
  });
</script>

<svelte:head><title>StudioNavigator · Sentropic</title></svelte:head>

<article lang={demoLocale} class="navigator-doc">
  <h1>StudioNavigator</h1>
  <p>{fr ? "Explorez un jardin fictif et retrouvez les passages qui documentent ses objets et leurs liens."
    : "Explore an invented garden and find the passages that document its objects and links."}</p>

  <div class="navigator-doc__controls">
    <Select label="Source" bind:value={() => source, value => { source = value as SourceChoice; }}>
      <option value="local">{fr ? "Copie locale" : "Local copy"}</option>
      <option value="service">Service</option>
      <option value="error">{fr ? "Service indisponible" : "Unavailable service"}</option>
    </Select>
    <Select label={fr ? "Public" : "Audience"} bind:value={() => audience, value => { audience = value as GardenAudience; }}>
      <option value="garden">{fr ? "Jardin" : "Garden"}</option>
      <option value="partner">{fr ? "Partenaire" : "Partner"}</option>
    </Select>
    <Select label={fr ? "Langue" : "Language"} value={demoLocale}
      onchange={event => { language = event.currentTarget.value as NavigatorLocale; }}>
      <option value="fr" lang="fr">Français</option>
      <option value="en" lang="en">English</option>
    </Select>
  </div>

  {#if demo}
    <StudioNavigator {...demo} locale={demoLocale} {can}>
      {#snippet renderSource(passage)}
        {#if "text" in passage.source}
          <blockquote class="navigator-doc__source">{passage.source.text}</blockquote>
        {/if}
      {/snippet}
    </StudioNavigator>
  {:else}
    <p role="status">{fr ? "Chargement" : "Loading"}</p>
  {/if}

  <h2>{fr ? "Intégration" : "Usage"}</h2>
  <pre><code>{'import { StudioNavigator } from "@sentropic/design-system-svelte/ontology-studio";\n\n<StudioNavigator {dataSource} {config} locale="fr" />'}</code></pre>
  <p>{fr ? "La copie locale contient les données du public choisi. Le service de démonstration simule les mêmes requêtes dans le navigateur."
    : "The local copy contains the selected audience’s data. The demo service simulates the same requests in the browser."}</p>
</article>

<style>
  .navigator-doc {
    min-inline-size: 0;
    padding: var(--st-spacing-4);
  }
  .navigator-doc__controls {
    display: flex;
    flex-wrap: wrap;
    gap: var(--st-spacing-3);
    margin-block: var(--st-spacing-4);
  }
  .navigator-doc__source,
  pre {
    overflow: auto;
    margin: 0;
    padding: var(--st-spacing-3);
    background: var(--st-semantic-surface-subtle);
    font-size: max(13px, var(--st-font-size-sm, .875rem));
  }
</style>
