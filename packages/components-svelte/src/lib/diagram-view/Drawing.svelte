<svelte:options namespace="svg" />

<script lang="ts">
  import type { Shape } from "@sentropic/diagram-canvas/views/host";
  let { root }: { root: Shape } = $props();
</script>

{#snippet node(shape: Shape)}
  <svelte:element this={shape.tag} {...shape.attrs}>{#if shape.content !== undefined}{shape.content}{/if}{#each shape.children ?? [] as child}{@render node(child)}{/each}</svelte:element>
{/snippet}

<svg {...root.attrs}>
  {#each root.children ?? [] as child}{@render node(child)}{/each}
</svg>
