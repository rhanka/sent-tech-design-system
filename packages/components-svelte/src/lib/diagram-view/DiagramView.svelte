<script lang="ts">
  import { onMount } from "svelte";
  import { DiagramViewHost, type DiagramViewProps } from "@sentropic/diagram-canvas/views/host";
  import Drawing from "./Drawing.svelte";
  import Button from "../Button.svelte";

  let props: DiagramViewProps = $props();
  let stage: HTMLDivElement;
  let revision = $state(0);
  const host = new DiagramViewHost(() => revision++);
  const frame = $derived.by(() => {
    void revision;
    return host.render(props);
  });

  function activate(e: MouseEvent | KeyboardEvent) {
    if (e.target instanceof Element) host.activate(stage, e.target, e, "key" in e ? e.key : undefined);
  }

  $effect(() => host.commit(frame, stage, id =>
    stage.querySelector<SVGElement>(`[data-card="${CSS.escape(id)}"] [data-toggle]`)?.focus()));
  onMount(() => {
    const observer = new ResizeObserver(() => host.resize(stage));
    observer.observe(stage);
    return () => observer.disconnect();
  });
</script>

<figure class="st-diagramView" aria-label={frame.title}>
  <div class="st-diagramView-controls">
    {#if frame.chooser}
      <select aria-label={frame.chooser.label} value={frame.chooser.index}
        onchange={event => host.chooseDiagram(event.currentTarget.selectedIndex)}>
        {#each frame.chooser.names as name, i}<option value={i}>{name}</option>{/each}
      </select>
    {/if}
    {#each frame.controls as control (control.action)}
      <Button variant="secondary" size="sm" aria-label={control.label}
        onclick={() => host.command(stage, control.action)}>{control.text}</Button>
    {/each}
  </div>
  {#if frame.notes}<details><summary>{frame.notes.summary}</summary><p>{frame.notes.text}</p></details>{/if}
  {#if frame.error}<p role="alert">{frame.error}</p>{/if}
  <!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions (keyboard camera and delegated SVG controls) -->
  <div class="st-diagramView-stage" bind:this={stage} role="region" tabindex="0" aria-label={frame.title}
    onclick={activate} onkeydown={activate}
    onwheel={e => host.wheel(stage, e)}
    onpointerdown={e => host.down(stage, e)}
    onpointermove={e => host.move(stage, e)}
    onpointerup={() => host.up()} onpointercancel={() => host.up()}>
    {#if frame.plan}
      <Drawing root={frame.plan.root} />
    {/if}
  </div>
</figure>
