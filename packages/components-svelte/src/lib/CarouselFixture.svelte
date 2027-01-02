<script lang="ts" module>
  import type { Snippet } from "svelte";
  import type {
    CarouselController, CarouselPreview, CarouselSlide,
  } from "@sentropic/design-system-carousel-core";

  export interface CarouselFixtureProps {
    items: readonly CarouselSlide[];
    background?: Snippet;
    control?: CarouselController | null;
    onPreview?: (preview: CarouselPreview) => void;
  }
</script>

<script lang="ts">
  import Carousel from "./Carousel.svelte";

  let { items, background, control = $bindable(null), onPreview }: CarouselFixtureProps = $props();
  let stageAvailable = $state(false);
</script>

<button type="button" onclick={() => { stageAvailable = true; }}>stage on</button>
<Carousel label="Ships" {items} {background} bind:control {stageAvailable} {onPreview} />
