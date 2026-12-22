<script lang="ts">
  import { sanitizeVisualProps, type DossierChartVisual } from "@sentropic/diagram-canvas/decision-dossier";
  import type { DossierVisualProps } from "./decision-dossier.js";

  let { visual, labels, charts }: DossierVisualProps<DossierChartVisual> = $props();

  const Chart = $derived(Object.hasOwn(charts, visual.chart) ? charts[visual.chart] : undefined);
  /** Charts scale their text with their drawing: drawn at the real width, a phone keeps it readable. */
  let frame = $state<HTMLElement>();
  let width = $state(0);
  $effect(() => {
    if (frame === undefined || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(([entry]) => (width = Math.round(entry?.contentRect.width ?? 0)));
    observer.observe(frame);
    return () => observer.disconnect();
  });
  const chartProps = $derived({
    label: visual.title,
    ...(width > 0 ? { width } : {}),
    ...sanitizeVisualProps(visual.props),
  });
</script>

{#if Chart}
  <div class="st-decisionDossierChart" bind:this={frame}><Chart {...chartProps} /></div>
{:else}
  <p role="alert">{labels.visualMissing(visual.chart)}</p>
{/if}

<style>
  .st-decisionDossierChart {
    max-width: 45rem;
    min-width: 0;
  }
</style>
