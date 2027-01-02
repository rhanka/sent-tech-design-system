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
  style={profile ? foldToggleStyle(headerHeight, side) : undefined}
  data-fold-button=""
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
  /* The zone header already subtracts the frame border. Return that
     inset to the toggle, including the fraction lost to border snapping. */
  :global(.st-diagramZone-header .st-diagramCard-toggle) {
    --frame-border: var(--st-component-diagramZone-borderWidth, 1.5px);
    margin: calc(var(--frame-border) + mod(var(--frame-border), var(--st-border-width-thin, 1px)));
  }

  /* Keep the DS hit target at camera zoom without enlarging the glyph. */
  :global(.st-diagramSceneFigure-node .st-iconButton[aria-expanded])::before {
    --hit-size: var(--st-component-iconButton-touchSize, 44px);
    min-width: max(var(--hit-size), var(--hit-size) / var(--st-diagram-zoom, 1));
    min-height: max(var(--hit-size), var(--hit-size) / var(--st-diagram-zoom, 1));
  }

  /* Same token remap as the engine fold-button rules (toggleStyle): the
     ghost hover resolves to the visible secondary-hover grey on the fold
     button itself, from the shipped stylesheet — no inline style. */
  :global(.st-iconButton[data-fold-button]) {
    --st-component-control-hoverBackground: var(--st-component-button-secondaryHoverBackground, var(--st-semantic-action-secondaryHover, var(--st-semantic-border-subtle)));
    --st-component-iconButton-focusRing: var(--st-semantic-border-interactive);
  }
</style>
