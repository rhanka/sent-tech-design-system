<script lang="ts" module>
  import type { Snippet } from "svelte";
  import type {
    CarouselController, CarouselPresentationOptions, CarouselSlide,
  } from "@sentropic/design-system-carousel-core";

  export interface CarouselItem extends CarouselSlide {
    content?: Snippet;
  }

  export interface CarouselProps extends CarouselPresentationOptions {
    label: string;
    items: readonly CarouselItem[];
    background?: Snippet;
    details?: Snippet;
    control?: CarouselController | null;
  }
</script>

<script lang="ts">
  import { onMount, untrack } from "svelte";
  import {
    carouselInitialIndex, carouselItemLabel, carouselLabels, carouselWaitingKey, mountCarousel,
  } from "@sentropic/design-system-carousel-core";

  let {
    items, label, background, details, labels = carouselLabels, listKey, loop,
    dots = true, index, instant, stageAvailable, disabled, onPosition, onPreview, onSettle,
    waiting, holdDelay, onLoadOrder, onStage, control = $bindable(null),
  }: CarouselProps = $props();

  let track: HTMLDivElement;
  let mounted = $state<ReturnType<typeof mountCarousel>>();
  let settled = $state<number>();
  const active = $derived(settled ?? carouselInitialIndex(items.length, index));
  const layout = $derived(JSON.stringify(items.map(item => item.id)));
  const staged = $derived(background != null && stageAvailable !== false);
  const waitingKey = $derived(carouselWaitingKey(items, staged, waiting, holdDelay));
  const calm = $derived(Boolean(instant || stageAvailable === false));
  const wraps = $derived(loop && items.length > 1);
  const name = (at: number) => carouselItemLabel(items, at, labels);
  const isDisabled = (at: number) => Boolean(items[at]?.lockedReason || disabled?.(at));

  let previousLayout: string;
  let previousList: string | undefined;
  onMount(() => {
    previousLayout = layout;
    previousList = listKey;
    const instance = mountCarousel(track, () => ({
      index, items, staged, waiting, holdDelay, onLoadOrder, onStage, instant: calm, loop, disabled: isDisabled, onPosition, onPreview,
      onSettle: at => {
        settled = at;
        onSettle?.(at);
      },
    }));
    mounted = instance;
    control = instance.controller;
    return () => {
      instance.destroy();
      control = null;
    };
  });

  $effect(() => {
    if (!mounted) return;
    if (layout !== previousLayout) {
      previousLayout = layout;
      untrack(() => mounted?.refresh());
    }
    if (listKey !== previousList) {
      previousList = listKey;
      untrack(() => mounted?.controller.reset(carouselInitialIndex(items.length, index)));
    }
  });
  $effect(() => {
    const instance = mounted;
    const motion = calm;
    const readiness = waitingKey;
    untrack(() => { if (motion !== undefined && readiness !== undefined) instance?.controller.syncMotion(); });
  });
</script>

<div class="st-carousel" role="group" aria-roledescription={labels.carousel} aria-label={label}>
  <div class="st-carousel__stage" data-stage={staged ? "3d" : "2d"}>
    {#if staged && background}
      <div class="st-carousel__background" aria-hidden="true">{@render background()}</div>
    {/if}
    <!-- svelte-ignore a11y_no_noninteractive_tabindex (The track receives carousel navigation keys.) -->
    <div class="st-carousel__track" bind:this={track} tabindex="0" role="group" aria-label={label}>
      {#each items as item, at (item.id)}
        <div class="st-carousel__item" data-carousel-id={item.id} role="group" aria-roledescription={labels.item}
          aria-label={name(at)} aria-hidden={at !== active || undefined} aria-disabled={isDisabled(at) || undefined}>
          {#if !staged && item.image}
            <img class="st-carousel__image" src={item.image.src} alt={item.image.alt} />
          {/if}
          {@render item.content?.()}
          {#if item.lockedReason}<p>{item.lockedReason}</p>{/if}
        </div>
      {/each}
    </div>
  </div>
  {@render details?.()}
  {#if items.length > 1}
    <div class="st-carousel__controls">
      <button type="button" aria-label={labels.previous} disabled={!wraps && active <= 0}
        onclick={() => mounted?.controller.previous()}><span aria-hidden="true">←</span></button>
      {#if dots}
        <div class="st-carousel__dots">
          {#each items as item, at (item.id)}
            <button type="button" aria-label={name(at)} aria-current={at === active ? "true" : undefined}
              onclick={() => mounted?.controller.go(at)}></button>
          {/each}
        </div>
      {:else}
        <span aria-hidden="true">{active + 1} / {items.length}</span>
      {/if}
      <button type="button" aria-label={labels.next} disabled={!wraps && active >= items.length - 1}
        onclick={() => mounted?.controller.next()}><span aria-hidden="true">→</span></button>
    </div>
  {/if}
  <div class="st-carousel__announcement" aria-live="polite" aria-atomic="true">
    {items[active] ? name(active) : ""}
  </div>
</div>
