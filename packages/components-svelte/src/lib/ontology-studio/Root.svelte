<script lang="ts">
  import { onDestroy, untrack } from "svelte";
  import { createStudioView, type StudioProps } from "@sentropic/graph/studio";
  import "@sentropic/graph/studio.css";
  import AppShell from "../AppShell.svelte";
  import AppChrome from "../AppChrome.svelte";
  import Drawer from "../Drawer.svelte";
  import Widgets from "./Widgets.svelte";

  let { part, ...props }: StudioProps & { part: string } = $props();
  const id = $props.id();
  const view = untrack(() => createStudioView(props, part));
  let page = $state.raw(view.snapshot);
  const remove = view.subscribe((next: typeof page) => { page = next; });
  $effect(() => {
    const next = { ...props };
    untrack(() => view.controller.update(next));
  });
  onDestroy(() => { remove(); view.destroy(); });
</script>

{#snippet render(widget: any)}
  <Widgets {widget} {view} {props} />
{/snippet}
{#snippet main()}
  <div class="st-studio__main">
    <div inert={!!page.model.state.source}>{@render render(page.main)}</div>
    {#if page.model.state.source}
      {@render render({ kind: "source", id: page.model.state.source.id })}
    {/if}
  </div>
{/snippet}
<div class="st-studio" data-view={page.model.state.activeView}>
  {#if part !== "OntologyStudio"}
    {@render render(page.part)}
  {:else}
    {#if props.embedded}
      <div class="st-studio__embed">
        <div class="st-studio__top"><strong>{props.dataset.label}</strong>{@render render(page.header)}</div>
        <div class="st-studio__panes">
          <aside aria-label={page.leftLabel} class="st-studio__pane">{@render render(page.left)}</aside>
          {@render main()}
          <aside aria-label={page.rightLabel} class="st-studio__pane">{@render render(page.right)}</aside>
        </div>
      </div>
    {:else}
      <AppShell variant="workspace" mainId={id} navigationLabel={page.leftLabel} contextLabel={page.rightLabel} {main}>
        {#snippet topChrome()}
          <AppChrome brandName={page.title} productName={props.dataset.label} />
          {@render render(page.header)}
        {/snippet}
        {#snippet navigationPanel()}{@render render(page.left)}{/snippet}
        {#snippet contextPanel()}{@render render(page.right)}{/snippet}
      </AppShell>
    {/if}
    {#if page.drawer}
      <Drawer open side={page.drawer} title={page.drawer === "left" ? page.leftLabel : page.rightLabel} onclose={page.close}>
        {@render render(page[page.drawer])}
      </Drawer>
    {/if}
  {/if}
</div>
