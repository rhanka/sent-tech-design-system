<script lang="ts" generics="Capability = unknown">
  import { onMount, tick, untrack, type Snippet } from "svelte";
  import {
    createStudioNavigator, type NavigatorAction, type Passage, type StudioNavigatorProps,
  } from "@sentropic/graph/studio/navigator";
  import "@sentropic/graph/navigator.css";
  import NavigatorWidgets from "./NavigatorWidgets.svelte";

  let { renderSource, ...props }: Omit<StudioNavigatorProps<Capability>, "renderSource"> & {
    renderSource?: Snippet<[Passage]>;
  } = $props();

  function controllerProps() {
    return { ...props, state: $state.snapshot(props.state), renderSource };
  }

  const controller = untrack(() => createStudioNavigator(controllerProps()));
  let frame = $state.raw(controller.snapshot());
  let root: HTMLElement;
  let scrollport: HTMLDivElement;
  let narrow = $state(false);
  let focusSequence: number | undefined;
  let copySequence: number | undefined;

  function dispatch(action: NavigatorAction) {
    controller.dispatch(action);
  }

  onMount(() => {
    const updateWidth = () => {
      narrow = getComputedStyle(scrollport).getPropertyValue("--st-navigator-narrow").trim() === "1";
    };
    const observer = typeof ResizeObserver === "undefined" ? undefined : new ResizeObserver(updateWidth);
    updateWidth();
    observer?.observe(root);

    const unsubscribe = controller.subscribe(next => { frame = next; });
    controller.start();
    return () => {
      observer?.disconnect();
      unsubscribe();
      controller.destroy();
    };
  });

  $effect.pre(() => {
    const next = controllerProps();
    untrack(() => controller.update(next));
  });

  $effect(() => {
    const focus = frame.focus;
    if (!focus || focus.sequence === focusSequence) return;
    focusSequence = focus.sequence;
    void tick().then(() => {
      if (focus.sequence !== focusSequence || !scrollport.isConnected) return;
      scrollport.querySelector<HTMLElement>("[data-navigator-title]")?.focus({ preventScroll: true });
      scrollport.scrollTop = focus.scroll;
    });
  });

  $effect(() => {
    const copy = frame.clipboard;
    if (!copy || copy.sequence === copySequence) return;
    copySequence = copy.sequence;
    void navigator.clipboard?.writeText(copy.text).catch(() => {});
  });
</script>

<section class="st-navigator" lang={props.locale ?? "fr"} bind:this={root}>
  <div class="st-navigator__scroll" bind:this={scrollport}
    onscroll={() => dispatch({ type: "scroll", position: scrollport.scrollTop })}>
    <NavigatorWidgets widgets={frame.widgets} {dispatch} {renderSource} {narrow} />
  </div>
</section>
