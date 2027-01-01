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
  const commitSlider = (w: any, event: Event) =>
    w.commit(Number((event.target as HTMLInputElement).value));
  const propertiesLabel = (w: any) =>
    w.title ?? w.label ?? props.labels?.["Properties"] ??
    (props.locale === "fr" ? "Propriétés" : "Properties");
  // Type glyph paint: hollow/box swatches are outline-only (no fill);
  // a bold border doubles the outline stroke width.
  const glyph = (w: any) => {
    const hollow = !!w.isBox || w.variant?.fill === "hollow" || w.variant?.fill === "none";
    const bold = w.variant?.border === "bold";
    const paint = w.color || "currentColor";
    return {
      fill: hollow ? "none" : paint,
      stroke: hollow || bold ? paint : "none",
      width: bold ? 2.8 : 1.4,
    };
  };
  // Entity-state menu reveal on the containing branch: hover/focus opens,
  // leaving the branch (or blurring out of it) dismisses after 180 ms,
  // Escape and outside pointerdown dismiss at once. Timers die on destroy.
  function revealBranch(node: HTMLElement, w: any) {
    let current = w;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let hovering = false;
    let focused = false;
    const cancel = () => {
      if (timer) {
        clearTimeout(timer);
        timer = undefined;
      }
    };
    const schedule = () => {
      cancel();
      timer = setTimeout(() => {
        timer = undefined;
        if (!hovering && !focused) current?.dismiss?.();
      }, 180);
    };
    const onEnter = () => { cancel(); hovering = true; current?.reveal?.(); };
    const onLeave = () => { hovering = false; schedule(); };
    const onFocusIn = (event: FocusEvent) => {
      // focusin bubbles: only the innermost branch containing the target
      // reveals, otherwise an ancestor branch steals a nested branch's menu.
      const targetBranch = (event.target as HTMLElement | null)?.closest?.(".st-studio__branch");
      if (targetBranch && targetBranch !== node) return;
      cancel(); focused = true; current?.reveal?.();
    };
    const onFocusOut = (event: FocusEvent) => {
      if (event.relatedTarget && node.contains(event.relatedTarget as Node)) return;
      focused = false;
      schedule();
    };
    const onKeydown = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || !current?.dismiss) return;
      cancel();
      current.dismiss();
    };
    const onPointerDown = (event: PointerEvent) => {
      if (!current?.dismiss || node.contains(event.target as Node)) return;
      cancel();
      current.dismiss();
    };
    node.addEventListener("pointerenter", onEnter);
    node.addEventListener("pointerleave", onLeave);
    node.addEventListener("focusin", onFocusIn);
    node.addEventListener("focusout", onFocusOut);
    window.addEventListener("keydown", onKeydown);
    window.addEventListener("pointerdown", onPointerDown);
    return {
      update(next: any) { current = next; },
      destroy() {
        cancel();
        node.removeEventListener("pointerenter", onEnter);
        node.removeEventListener("pointerleave", onLeave);
        node.removeEventListener("focusin", onFocusIn);
        node.removeEventListener("focusout", onFocusOut);
        window.removeEventListener("keydown", onKeydown);
        window.removeEventListener("pointerdown", onPointerDown);
      },
    };
  }
  // Scroll the passage opened in the source viewer into view, once per
  // citeKey (owner-scoped id); later renders of the same passage do not
  // scroll again.
  let scrolledCiteKey: string | null = null;
  function scrollCurrent(node: HTMLElement, w: any) {
    const scroll = () => {
      if (!w?.current || !node.isConnected || typeof node.scrollIntoView !== "function") {
        // Viewer closed: forget the scrolled passage so reopening it
        // scrolls again. While a source is open, non-current passages
        // must not reset the key (they update alongside the current one).
        if (!view.snapshot.model.state.source) scrolledCiteKey = null;
        return;
      }
      const key = w.citeKey ?? `${w.owner ?? ""}#${w.citeId ?? ""}`;
      if (scrolledCiteKey === key) return;
      scrolledCiteKey = key;
      node.scrollIntoView({ block: "nearest" });
    };
    const raf = typeof requestAnimationFrame === "function"
      ? requestAnimationFrame : (fn: () => void) => setTimeout(fn, 0);
    raf(scroll);
    return { update(next: any) { w = next; scroll(); } };
  }
</script>

{#snippet draw(w: any)}
  {#if w}
    {#if w.kind === "button"}
      <Button size="sm" variant={w.pressed ? "primary" : "ghost"} onclick={w.run}
        title={w.title} disabled={w.disabled} aria-label={w.title} aria-pressed={w.pressed}>
        {#if w.shape || w.color}
          {@const g = glyph(w)}
          <svg width="14" height="14" viewBox="-7 -7 14 14" aria-hidden="true">
            <path d={shapeSvgPath(w.shape || "dot", 5)} fill={g.fill} stroke={g.stroke} stroke-width={g.width}/>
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
      {#if w.commit}
        <!-- Native change (drag end) bubbles from the slider input to this
             enclosing element: commit once, after live input updates. -->
        <div onchange={(event) => commitSlider(w, event)}>
          <Slider size="sm" label={w.label} value={w.value} min={w.min} max={w.max} step={w.step}
            disabled={w.disabled} onchange={w.run} />
        </div>
      {:else}
        <Slider size="sm" label={w.label} value={w.value} min={w.min} max={w.max} step={w.step}
          disabled={w.disabled} onchange={w.run} />
      {/if}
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
        data-cite-key={w.citeKey} data-cite-current={w.current ? "true" : undefined}
        aria-current={w.current ? "true" : undefined}
        use:scrollCurrent={w}
        use:revealBranch={w}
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
