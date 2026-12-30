<script>
  import DecisionDossierText from "../../components-svelte/src/lib/DecisionDossierText.svelte"
  import { textSections } from "./tables.js"

  let { source } = $props()
</script>

{#each textSections(source) as section}
  {#if section.heading}
    <svelte:element this={"h" + section.level} class="dossier-text-heading">{section.heading}</svelte:element>
  {:else if section.headings}
    <table class="dossier-table">
      <thead><tr>{#each section.headings as label}<th scope="col"><DecisionDossierText source={label} /></th>{/each}</tr></thead>
      <tbody>
        {#each section.rows as row}
          <tr>{#each row as value}<td><DecisionDossierText source={value} /></td>{/each}</tr>
        {/each}
      </tbody>
    </table>
  {:else}
    <DecisionDossierText source={section.text} />
  {/if}
{/each}

<style>
  .dossier-text-heading {
    margin-block: 0.75rem 0.375rem;
    font-size: 1em;
    overflow-wrap: anywhere;
  }
  table {
    width: 100%;
    table-layout: fixed;
    border-collapse: collapse;
    text-align: start;
    font-size: 0.875rem;
  }
  th, td {
    border: 1px solid var(--st-semantic-border-subtle);
    padding: clamp(0.125rem, 1vw, 0.625rem);
    vertical-align: top;
    overflow-wrap: anywhere;
  }
  th { background: var(--st-semantic-surface-subtle); text-align: start; }
</style>
