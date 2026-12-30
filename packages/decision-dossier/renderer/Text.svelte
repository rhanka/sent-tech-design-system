<script>
  import DecisionDossierText from "../../components-svelte/src/lib/DecisionDossierText.svelte"
  import { textSections } from "../tables.mjs"
  import { parseDossierText } from "./validation.js"

  let { source } = $props()

  function plainHeading(label) {
    return parseDossierText(label)
      .flatMap(block => block.type === "paragraph" ? [block.inlines] : block.items)
      .map(inlines => inlines.map(inline => inline.text).join(""))
      .join(" ")
  }
</script>

{#each textSections(source) as section}
  {#if section.heading}
    <svelte:element this={"h" + section.level} class="dossier-text-heading">{section.heading}</svelte:element>
  {:else if section.headings}
    {@const labels = section.headings.map(plainHeading)}
    <table class="dossier-table" role="table">
      <thead role="rowgroup"><tr role="row">{#each section.headings as label}<th scope="col" role="columnheader"><DecisionDossierText source={label} /></th>{/each}</tr></thead>
      <tbody role="rowgroup">
        {#each section.rows as row}
          <tr role="row">
            {#each row as value, column}
              <td role="cell">
                <span class="phone-label" aria-hidden="true">{labels[column] ?? ""}</span>
                <DecisionDossierText source={value} />
              </td>
            {/each}
          </tr>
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
  .phone-label { display: none; }
  @media (max-width: 600px) {
    table, tbody { display: block; }
    thead { position: absolute; clip-path: inset(50%); width: 1px; height: 1px; overflow: hidden; }
    tr { display: block; }
    tbody tr + tr { margin-block-start: 0.625rem; }
    td {
      display: grid;
      grid-template-columns: minmax(0, 1fr) minmax(0, 2fr);
      gap: 0.5rem;
      padding: 0.375rem 0.5rem;
    }
    td + td { border-block-start: 0; }
    .phone-label { display: block; font-weight: 600; }
  }
</style>
