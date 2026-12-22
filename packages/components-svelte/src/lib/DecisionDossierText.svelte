<script lang="ts">
  import { parseDossierText, type DossierInline } from "@sentropic/diagram-canvas/decision-dossier";

  let { source }: { source: string | undefined } = $props();
  const blocks = $derived(parseDossierText(source));
</script>

{#snippet inlines(entries: readonly DossierInline[])}
  {#each entries as entry, index (index)}{#if entry.type === "strong"}<strong>{entry.text}</strong>{:else if entry.type === "code"}<code>{entry.text}</code>{:else if entry.type === "link"}<a href={entry.href} rel="noopener noreferrer">{entry.text}</a>{:else}{entry.text}{/if}{/each}
{/snippet}

{#if blocks.length > 0}
  <div class="st-decisionDossierText">
    {#each blocks as block, index (index)}
      {#if block.type === "paragraph"}
        <p>{@render inlines(block.inlines)}</p>
      {:else}
        <svelte:element this={block.ordered ? "ol" : "ul"}>
          {#each block.items as item, position (position)}<li>{@render inlines(item)}</li>{/each}
        </svelte:element>
      {/if}
    {/each}
  </div>
{/if}

<style>
  .st-decisionDossierText {
    color: var(--st-semantic-text-secondary);
    display: grid;
    gap: 0.625rem;
    line-height: 1.55;
    max-width: 78ch;
    overflow-wrap: anywhere;
  }

  .st-decisionDossierText p,
  .st-decisionDossierText :is(ol, ul) {
    margin: 0;
  }

  .st-decisionDossierText p {
    white-space: pre-line;
  }

  .st-decisionDossierText :is(ol, ul) {
    padding-inline-start: 1.25rem;
  }

  .st-decisionDossierText strong {
    color: var(--st-semantic-text-primary);
  }

  .st-decisionDossierText code {
    font-family: var(--st-font-mono, ui-monospace, monospace);
    font-size: 0.9em;
  }

  .st-decisionDossierText a {
    color: var(--st-semantic-text-link);
  }
</style>
