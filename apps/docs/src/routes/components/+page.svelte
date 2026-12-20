<script lang="ts">
  import { Card, Link } from "@sentropic/design-system-svelte";
  import { locale } from "$lib/locale.svelte";
  import { buildComponentNavGroups, buildOntologyNav } from "$lib/docs-navigation";

  const groups = $derived(buildComponentNavGroups(locale.value));
  const ontologyItems = $derived(buildOntologyNav(locale.value));
  const total = $derived(groups.reduce((n, g) => n + g.items.length, 0));
</script>

<div class="docs-page">
  <section class="docs-hero">
    <p class="docs-hero-kicker">
      {locale.value === "fr" ? "Section · Catalogue" : "Section · Catalog"}
    </p>
    <h1>{locale.value === "fr" ? "Composants" : "Components"}</h1>
    <p>
      {#if locale.value === "fr"}
        Le catalogue des composants du design system, groupés par catégorie. Chaque page composant
        est rendue à l'identique en Svelte, React, Vue et Angular.
      {:else}
        The design system component catalog, grouped by category. Each component page renders
        identically in Svelte, React, Vue, and Angular.
      {/if}
    </p>
    <p class="components-meta">
      {total} {locale.value === "fr" ? "composants" : "components"}
    </p>
  </section>

  <Link href="/components/cited-source-viewer">CitedSourceViewer · Svelte</Link>

  <section class="docs-section" aria-labelledby="ontology-heading">
    <h2 id="ontology-heading">{locale.value === "fr" ? "Ontologie" : "Ontology"}</h2>
    <div class="ontology-grid">
      {#each ontologyItems as item (item.slug)}
        <a class="components-card-link" href={item.href}>
          <Card class="ontology-card" interactive>
            <span class="components-card-name">{item.label}</span>
            <span class="ontology-card-desc">{item.description}</span>
          </Card>
        </a>
      {/each}
    </div>
  </section>

  <section class="docs-section" aria-label="Dataviz">
    <Card class="dataviz-banner">
      <h2 class="dataviz-banner-title">
        {locale.value === "fr" ? "Graphiques & BI (dataviz)" : "Charts & BI (dataviz)"}
      </h2>
      <p class="dataviz-banner-text">
        {#if locale.value === "fr"}
          Les composants de graphiques et de BI pilotés par store des paquets
          <code>@sentropic/dataviz-*</code> sont développés dans ce dépôt ; leur
          intégration à ce catalogue se fait par lots.
        {:else}
          The store-driven chart and BI components of the
          <code>@sentropic/dataviz-*</code> packages are developed in this
          repository; their integration into this catalog ships in batches.
        {/if}
      </p>
      <p class="dataviz-banner-links">
        <Link href="https://www.npmjs.com/package/@sentropic/dataviz-core" external
          >{locale.value === "fr" ? "Paquets dataviz sur npm" : "Dataviz packages on npm"}</Link
        >
        <Link href="https://github.com/rhanka/sent-tech-design-system/tree/main/packages" external
          >{locale.value === "fr" ? "Sources dans ce dépôt" : "Sources in this repository"}</Link
        >
      </p>
    </Card>
  </section>

  {#each groups as group (group.label)}
    <section class="docs-section">
      <h2>{group.label}</h2>
      <div class="components-grid">
        {#each group.items as item (item.slug)}
          <a class="components-card-link" href={item.href}>
            <Card class="components-card" interactive>
              <span
                class:components-card-status--documented={item.status === "documented"}
                class="components-card-status"
                aria-hidden="true"
              ></span>
              <span class="components-card-name">{item.label}</span>
            </Card>
          </a>
        {/each}
      </div>
    </section>
  {/each}
</div>

<style>
  .components-meta {
    color: var(--st-semantic-text-secondary);
    font-size: 0.9375rem;
    margin-top: 0.5rem;
  }

  .components-grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(12rem, 1fr));
    gap: 0.75rem;
  }

  .components-card-link {
    text-decoration: none;
  }

  .components-card-link :global(.components-card) {
    align-items: center;
    display: flex;
    gap: 0.5rem;
    padding: 0.75rem 1rem;
  }

  .components-card-status {
    background: var(--st-semantic-border-strong, #94a3b8);
    border-radius: 50%;
    flex: 0 0 auto;
    height: 0.5rem;
    width: 0.5rem;
  }

  .components-card-status--documented {
    background: var(--st-semantic-status-success, #16a34a);
  }

  .components-card-name {
    color: var(--st-semantic-text-primary);
    font-size: 0.95rem;
    font-weight: 650;
  }

  .ontology-grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(17rem, 1fr));
    gap: 0.75rem;
  }

  .components-card-link :global(.ontology-card) {
    display: flex;
    flex-direction: column;
    gap: 0.35rem;
    height: 100%;
    padding: 1rem 1.25rem;
  }

  .ontology-card-desc {
    color: var(--st-semantic-text-secondary);
    font-size: 0.875rem;
    line-height: 1.5;
  }

  :global(.st-card.dataviz-banner) {
    border-color: var(--st-semantic-border-strong);
    padding: 1.25rem 1.5rem;
  }

  .dataviz-banner-title {
    color: var(--st-semantic-text-primary);
    font-size: 1.125rem;
    margin: 0 0 0.5rem;
  }

  .dataviz-banner-text {
    color: var(--st-semantic-text-secondary);
    font-size: 0.95rem;
    line-height: 1.6;
    margin: 0;
    max-width: 60rem;
  }

  .dataviz-banner-links {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem 1.5rem;
    margin: 0.75rem 0 0;
  }
</style>
