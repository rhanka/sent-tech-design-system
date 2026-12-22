<script lang="ts">
  import type { CardDrawing } from "@sentropic/diagram-canvas";
  import DiagramFoldToggle from "./DiagramFoldToggle.svelte";
  import type { DiagramCardToggle } from "./diagramCardModel.js";

  /** The part the shared card and container mount when the notation draws the element itself. */
  let { drawing, toggle, onSelect }: {
    drawing: CardDrawing;
    toggle?: DiagramCardToggle | undefined;
    onSelect: () => void;
  } = $props();
</script>

<!-- svelte-ignore a11y_no_static_element_interactions -->
<!-- svelte-ignore a11y_click_events_have_key_events -->
<div {...drawing.attributes} onclick={drawing.selectable ? onSelect : undefined}>
  {#if drawing.svg}<svg {...drawing.svg}>{@html drawing.markup}</svg>{:else}{@html drawing.markup}{/if}
</div>{drawing.toggle ? " " : ""}{#if toggle !== undefined}
  <DiagramFoldToggle {...drawing.toggle} {...toggle} />
{/if}

<style>
  /* The native fold button is a sibling of the drawing. */
  .st-diagramArchimate-svg, .st-diagramErd-svg, .st-diagramProcess-svg, .st-diagramState-svg { height: 100%; width: 100%; }
  /* The markup is an SVG fragment: injected into HTML the parser would make an
     XHTML `G` of it and every self-closing `<rect/>` would swallow the text that
     follows. The frame stroke sits on the edge of the box, so the viewport must
     not clip it. */
  .st-diagramArchimate-svg svg, .st-diagramErd-svg svg { display: block; overflow: visible; }
</style>
