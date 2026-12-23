<script lang="ts">
  import { isSafeImageUrl, type DossierImageVisual } from "@sentropic/diagram-canvas/decision-dossier";
  import type { DossierVisualProps } from "./decision-dossier.js";

  let { visual, labels }: DossierVisualProps<DossierImageVisual> = $props();
</script>

{#if isSafeImageUrl(visual.src)}
  <img src={visual.src} alt={visual.alt} width={visual.width} height={visual.height} loading="lazy" decoding="async" />
{:else}
  <p role="alert">{labels.visualFailed(visual.alt)}</p>
{/if}

<style>
  img {
    border: 1px solid var(--st-semantic-border-subtle);
    display: block;
    height: auto;
    max-width: 100%;
  }
</style>
