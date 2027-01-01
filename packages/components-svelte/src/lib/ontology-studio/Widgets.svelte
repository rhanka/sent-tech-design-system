<script lang="ts">
  import { untrack } from "svelte";
  import { renderInlineMarkdown, type StudioProps, type StudioView } from "@sentropic/graph/studio";
  import { attachPart } from "@sentropic/graph/studio/canvas";
  import { shapeSvgPath } from "@sentropic/graph";
  import Button from "../Button.svelte";
  import Checkbox from "../Checkbox.svelte";
  import Slider from "../Slider.svelte";
  import Search from "../Search.svelte";
  import EntityInspector from "../EntityInspector.svelte";

  let { widget, view, props }: { widget: any; view: StudioView; props: StudioProps } = $props();
  function attach(element: HTMLElement, kind: string) {
    const destroy = untrack(() => attachPart(element, kind, view, props));
    return { destroy };
  }
  const propertiesLabel = (w: any) =>
    w.title ?? w.label ?? props.labels?.["Properties"] ??
    (props.locale === "fr" ? "Propriétés" : "Properties");
</script>

{#snippet draw(w: any)}
  {#if w}
    {#if w.kind === "button"}
      <Button size="sm" variant={w.pressed ? "primary" : "ghost"} onclick={w.run}
        title={w.title} disabled={w.disabled} aria-label={w.title} aria-pressed={w.pressed}>
        {#if w.shape || w.color}
          <svg width="14" height="14" viewBox="-7 -7 14 14" aria-hidden="true">
            <path d={shapeSvgPath(w.shape || "dot", 5)} fill={w.color || "currentColor"}/>
          </svg>
        {/if}
        {w.label}
      </Button>
    {:else if w.kind === "section"}
      <section class="st-studio__section">
        <Button size="sm" variant="secondary" aria-expanded={w.expanded} onclick={w.run}>
          {w.label}<span aria-hidden="true">{w.expanded ? "−" : "+"}</span>
        </Button>
        {#if w.expanded}
          <div class="st-studio__stack">{#each w.children as child}{@render draw(child)}{/each}</div>
        {/if}
      </section>
    {:else if w.kind === "checkbox"}
      <Checkbox label={w.label} checked={w.checked} disabled={w.disabled}
        onchange={(event) => w.run(event.currentTarget.checked)} />
    {:else if w.kind === "table"}
      <div class="st-studio__table-scroll" role="region" aria-label={w.label} tabindex="0">
        <table class="st-studio__table">
          <caption>{w.label}</caption>
          <thead><tr>{#each w.headers as header}<th scope="col">{header}</th>{/each}</tr></thead>
          <tbody>{#each w.rows as cells}
            <tr>{#each cells as cell}
              <td>{#if cell?.kind}{@render draw(cell)}{:else}{cell}{/if}</td>
            {/each}</tr>
          {/each}</tbody>
        </table>
      </div>
    {:else if w.kind === "search"}
      <Search size="sm" fluid placeholder={w.label} aria-label={w.label}
        bind:value={() => w.value, (value) => w.run(value)}
        onkeydown={(event) => { if (event.key === "Enter") w.submit?.(); }} />
    {:else if w.kind === "slider"}
      <Slider size="sm" label={w.label} value={w.value} min={w.min} max={w.max} step={w.step} onchange={w.run} />
    {:else if w.kind === "canvas"}
      <div class="st-studio__host" role="group" tabindex="0" aria-label={view.snapshot.graphLabel}
        use:attach={"canvas"}></div>
    {:else if w.kind === "source" || (w.kind === "citations" && props.renderCitations)}
      {#key w.kind === "citations" ? w.owner : w.id}
        <div class={"st-studio__" + w.kind} role="region" aria-label="Citations" use:attach={w.kind}></div>
      {/key}
    {:else if w.kind === "properties"}
      <div class="st-studio__properties">
        <EntityInspector
          entity={{
            title: w.entityTitle ?? w.title ?? w.label ?? "",
            properties: w.rows ?? [],
            provenance: [],
            slideRefs: [],
            workbookRefs: [],
            neighbours: [],
          }}
          labels={{ properties: propertiesLabel(w) }} />
      </div>
    {:else if w.kind === "heading"}
      <h3 class="st-studio__heading">{w.label}</h3>
    {:else if w.kind === "markdown"}
      <div class="st-studio__markdown">{@html renderInlineMarkdown(w.label)}</div>
    {:else}
      <div class={"st-studio__" + w.kind} role={w.kind === "status" ? "status" : undefined}
        style:padding-inline-start={w.indent ? w.indent + "rem" : undefined}>
        {w.label ?? ""}{#each w.children ?? [] as child}{@render draw(child)}{/each}
      </div>
    {/if}
  {/if}
{/snippet}

{@render draw(widget)}

<style>
  /* Scoped to this properties child only: the section button above already
     carries the (single visible) Properties heading, and the entity heading
     duplicates the inspector heading, so both EntityInspector headings are
     suppressed here. Multi-line values keep their line breaks. */
  .st-studio__properties :global(.st-entityInspector__header),
  .st-studio__properties :global(.st-entityInspector__sectionTitle) {
    display: none;
  }
  .st-studio__properties :global(.st-entityInspector__property dd) {
    white-space: pre-line;
  }
  .st-studio__properties :global(.st-entityInspector__body) {
    padding: 0;
    overflow: visible;
  }
</style>
