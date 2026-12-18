<script lang="ts">
  import IconButton from "./IconButton.svelte";
  import { Minus, Plus } from "./lucide/index.js";
  import { foldToggleStyle, type FoldToggleProps } from "./diagramCardModel.js";

  let { label, collapsed, onToggle, profile, headerHeight, side }: FoldToggleProps = $props();
</script>

<IconButton
  size="sm"
  variant="ghost"
  class={profile && `st-diagram${profile}-toggle`}
  style={profile && foldToggleStyle(headerHeight, side)}
  aria-label={label}
  aria-expanded={!collapsed}
  onclick={onToggle}
>
  {#if collapsed}
    <Plus size="var(--st-component-button-anatomy-density-sm-fontSize)" aria-hidden="true" />
  {:else}
    <Minus size="var(--st-component-button-anatomy-density-sm-fontSize)" aria-hidden="true" />
  {/if}
</IconButton>

<style>
  /* Keep the DS hit target at camera zoom without enlarging the glyph. */
  :global(.st-diagramSceneFigure-node .st-iconButton[aria-expanded])::before {
    --hit-size: var(--st-component-iconButton-touchSize, 44px);
    min-width: max(var(--hit-size), var(--hit-size) / var(--st-diagram-zoom, 1));
    min-height: max(var(--hit-size), var(--hit-size) / var(--st-diagram-zoom, 1));
  }
</style>
