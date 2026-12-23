<script lang="ts">
  import { sanitizeVisualProps, type DossierComponentVisual } from "@sentropic/diagram-canvas/decision-dossier";
  import type { DossierVisualProps } from "./decision-dossier.js";

  let { visual, labels, components }: DossierVisualProps<DossierComponentVisual> = $props();

  const Live = $derived(Object.hasOwn(components, visual.name) ? components[visual.name] : undefined);
  const liveProps = $derived(sanitizeVisualProps(visual.props));
</script>

{#if Live}
  <Live {...liveProps} />
{:else}
  <p role="alert">{labels.visualMissing(visual.name)}</p>
{/if}
