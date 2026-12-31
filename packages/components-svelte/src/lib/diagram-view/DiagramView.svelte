<script lang="ts">
  import { onMount } from "svelte";
  import { DiagramViewHost, type DiagramViewProps } from "@sentropic/diagram-canvas/views/host";
  import Drawing from "./Drawing.svelte";
  import Button from "../Button.svelte";
  import Icon from "../Icon.svelte";
  import IconButton from "../IconButton.svelte";
  import Tooltip from "../Tooltip.svelte";

  let props: DiagramViewProps = $props();
  let stage: HTMLDivElement;
  let Tools = $state.raw<typeof import("./Tools.svelte").default>();
  const edit = () => host.edit(stage, async () => { Tools = (await import("./Tools.svelte")).default; }, (callback, delay) => {
    const timer = setTimeout(callback, delay);
    return () => clearTimeout(timer);
  });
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
    return () => { observer.disconnect(); host.dispose(); };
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
    {#if frame.edit}
      <strong class="st-diagramView-title">{frame.title}</strong>
      <div class="st-diagramView-camera">
        {#each frame.edit.camera as control (control.action)}
          <Tooltip content={control.label} placement="bottom">
            <IconButton variant="secondary" aria-label={control.label} onclick={() => host.command(stage, control.action)}>
              <Icon name={control.icon} />
            </IconButton>
          </Tooltip>
        {/each}
      </div>
      <span class="st-diagramView-edit"><Button onclick={edit}>{frame.edit.label}</Button></span>
      {#if frame.panel && Tools}<Tools panel={frame.panel} />{/if}
    {:else}
      {#each frame.controls as control (control.action)}
        <Button variant="secondary" size="sm" aria-label={control.label}
          onclick={() => host.command(stage, control.action)}>{control.text}</Button>
      {/each}
    {/if}
  </div>
  {#if frame.notes}<details><summary>{frame.notes.summary}</summary><p>{frame.notes.text}</p></details>{/if}
  {#if frame.error}<p role="alert">{frame.error}</p>{/if}
  <!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions (keyboard camera and delegated SVG controls) -->
  <div class="st-diagramView-stage" bind:this={stage} role="region" tabindex="0" aria-label={frame.title}
    data-editing={frame.panel ? "" : undefined} onclick={activate} onkeydown={activate} onscroll={() => host.scroll()}
    onwheel={e => host.wheel(stage, e)}
    onpointerdown={e => host.down(stage, e)}
    onpointermove={e => host.move(stage, e)}
    onpointerup={e => host.up(e)} onpointercancel={e => host.cancel(e.pointerId)}
    onlostpointercapture={e => host.lost(stage, e.pointerId)}>
    {#if frame.plan}
      <Drawing root={frame.plan.root} />
    {/if}
    {#each frame.panel?.handles ?? [] as h (h.id)}
      <button type="button" class="st-diagramView-handle" aria-label={h.name} data-handle={h.id} data-kind={h.kind}
        title={h.name} style:left={h.left + "px"} style:top={h.top + "px"}
        style:--st-link-handle-x={h.dx ? h.dx + "px" : undefined} style:--st-link-handle-y={h.dy ? h.dy + "px" : undefined}>
        {#if h.kind === "handle"}<Icon name="move" />{/if}
      </button>
    {/each}
    {#if frame.panel}
      <div class="st-diagramView-reconnectNotice" role="alert"
        style:left={frame.panel.reconnectNotice && frame.panel.reconnectNotice.left + "px"}
        style:top={frame.panel.reconnectNotice && frame.panel.reconnectNotice.top + "px"}>{frame.panel.reconnectNotice?.message}</div>
    {/if}
  </div>
  {#if frame.plan?.legend?.typeKey}
    <div class="st-diagramView-legend"><Drawing root={frame.plan.legend.root} /></div>
  {:else if frame.plan?.legend}
    <details class="st-diagramView-legend" open>
      <summary>{frame.plan.legend.title}</summary>
      <Drawing root={frame.plan.legend.root} />
    </details>
  {/if}
  {#if frame.notice}<p role="status">{frame.notice}</p>{/if}
</figure>
