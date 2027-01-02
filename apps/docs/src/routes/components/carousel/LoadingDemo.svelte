<script lang="ts">
  import { onDestroy } from "svelte";
  import { Carousel } from "@sentropic/design-system-svelte";
  import type { CarouselLabels, CarouselReadiness, CarouselSlide, CarouselWaiting } from "@sentropic/design-system-carousel-core";
  import { drawModel } from "./models";

  let { items, labels, label, waiting, stageAvailable }: {
    items: readonly CarouselSlide[];
    labels: CarouselLabels;
    label: string;
    waiting: CarouselWaiting;
    stageAvailable: boolean;
  } = $props();

  let canvas = $state<HTMLCanvasElement>();
  let model = $state<string | null>(null);
  let ready = $state<Record<string, CarouselReadiness>>({});
  let order: readonly string[] = [];
  let loading: ReturnType<typeof setTimeout> | undefined;
  let started: string | undefined;

  const slides = $derived(items.map((item, index) => ({
    ...item,
    readiness: ready[item.id] ?? (waiting === "hold" && index === 0 ? "ready" : "pending"),
  } as const)));

  function loadNext() {
    if (loading !== undefined) return;
    const id = order.find(id => slides.some(item => item.id === id && item.readiness === "pending"));
    if (!id) return;
    started = id;
    loading = setTimeout(() => {
      loading = undefined;
      started = undefined;
      ready[id] = "ready";
      loadNext();
    }, 2600);
  }

  function prioritize(indices: readonly number[]) {
    order = indices.map(index => items[index].id);
    if (started && slides.some(item => item.id === order[0] && item.readiness === "pending") && order[0] !== started) {
      clearTimeout(loading);
      loading = undefined;
      started = undefined;
    }
    loadNext();
  }

  $effect(() => { if (canvas) drawModel(canvas, model); });
  onDestroy(() => clearTimeout(loading));
</script>

{#snippet background()}
  <canvas bind:this={canvas} width="720" height="360"></canvas>
{/snippet}
<div class="demo">
  <Carousel items={slides} {labels} {label} {waiting} {background} {stageAvailable} loop
  onLoadOrder={prioritize} onStage={stage => { model = stage.modelId; }} />
</div>

<style>
  .demo :global(.st-carousel__stage) {
    background: #edf1f4;
    color: #1d2b38;
  }

  canvas {
    display: block;
    inline-size: 100%;
    block-size: 100%;
    object-fit: cover;
  }
</style>
