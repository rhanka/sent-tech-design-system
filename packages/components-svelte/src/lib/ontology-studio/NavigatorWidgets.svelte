<script lang="ts">
  import type { Snippet } from "svelte";
  import type { Filter, NavigatorAction, NavigatorWidget, Passage } from "@sentropic/graph/studio/navigator";
  import Button from "../Button.svelte";
  import Icon from "../Icon.svelte";
  import IconButton from "../IconButton.svelte";
  import Search from "../Search.svelte";
  import Tabs from "../Tabs.svelte";
  import Select from "../Select.svelte";
  import { ICONS, type IconName } from "../icons.js";

  type Widget<K extends NavigatorWidget["kind"]> = Extract<NavigatorWidget, { kind: K }>;
  let { widgets, dispatch, narrow, renderSource }: {
    widgets: NavigatorWidget[];
    dispatch: (action: NavigatorAction) => void;
    narrow: boolean;
    renderSource?: Snippet<[Passage]>;
  } = $props();

  function filter(widget: Widget<"filters">, id: string, value?: Filter["in"][number]) {
    const filters: Filter[] = widget.value.filter(item => item.by !== id);
    if (value !== undefined) filters.push({ by: id, in: [value] });
    dispatch({ ...widget.action, filters });
  }

  function filterValue(widget: Widget<"filters">, id: string) {
    return widget.value.find(item => item.by === id)?.in[0];
  }

  function selectTab(tabs: Widget<"tabs">, value: string) {
    const selected = tabs.tabs.find(item => item.tab === value);
    if (selected) dispatch(selected.button.action);
  }

  function moveTab(event: KeyboardEvent, tabs: Widget<"tabs">) {
    if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key) ||
        !(event.target instanceof HTMLElement) || event.target.getAttribute("role") !== "tab") return;
    const controls = Array.from(event.target.parentElement?.querySelectorAll<HTMLElement>('[role="tab"]') ?? []);
    const current = controls.indexOf(event.target);
    const last = tabs.tabs.length - 1;
    const next = event.key === "Home" ? 0 : event.key === "End" ? last
      : (current + (event.key === "ArrowRight" ? 1 : last)) % tabs.tabs.length;
    const item = tabs.tabs[next];
    if (!item) return;
    event.preventDefault();
    dispatch(item.button.action);
    controls[next]?.focus();
  }
</script>

{#snippet sign(value?: string)}
  {#if value && Object.hasOwn(ICONS, value)}
    <Icon name={value as IconName} size={16} />
  {:else if value && Array.from(value).length <= 2}
    <span aria-hidden="true">{value}</span>
  {/if}
{/snippet}

{#snippet mark(state: Widget<"state">["mark"])}
  <span class="st-navigator__state" data-line={state.line}>
    <span class="st-navigator__stroke" aria-hidden="true"></span>
    <span aria-hidden="true">{state.sign}</span>
    {state.label}
  </span>
{/snippet}

{#snippet button(w: Widget<"button">)}
  {@const name = w.spoken ?? w.label}
  {#if w.action.type === "copy"}
    <IconButton aria-label={name} title={name} disabled={w.disabled} onclick={() => dispatch(w.action)} size="sm">
      <Icon name="copy" />
    </IconButton>
  {:else if Array.from(w.label).length > 15}
    <span class="st-navigator__named-action">
      {@render sign(w.sign)}
      <span aria-hidden="true">{w.label}</span>
      <IconButton aria-label={name} title={name} disabled={w.disabled} aria-pressed={w.pressed}
        onclick={() => dispatch(w.action)} size="sm">
        <Icon name="arrow-right" />
      </IconButton>
      {#if w.count}<span class="st-navigator__count" aria-hidden="true">{w.count}</span>{/if}
    </span>
  {:else}
    <span class="st-navigator__named-action">
      {@render sign(w.sign)}
      <Button size="sm" variant={w.pressed ? "secondary" : "ghost"} aria-label={name} aria-pressed={w.pressed}
        disabled={w.disabled} onclick={() => dispatch(w.action)}>
        {#if w.action.type === "back"}<Icon name="arrow-left" />{/if}
        {w.label}
      </Button>
      {#if w.count}<span class="st-navigator__count" aria-hidden="true">{w.count}</span>{/if}
    </span>
  {/if}
{/snippet}

{#snippet draw(w: NavigatorWidget)}
  {#if w.kind === "heading"}
    <svelte:element this={`h${w.level}`} tabindex={w.target ? -1 : undefined}
      data-navigator-title={w.target ? "" : undefined}>{w.text}</svelte:element>
  {:else if w.kind === "text"}
    <span class="st-navigator__text">{w.text}</span>
  {:else if w.kind === "type"}
    <span class="st-navigator__type">{@render sign(w.sign)} {w.label}</span>
  {:else if w.kind === "state"}
    {@render mark(w.mark)}
  {:else if w.kind === "button"}
    {@render button(w)}
  {:else if w.kind === "actions"}
    <div class="st-navigator__actions">{@render list(w.children)}</div>
  {:else if w.kind === "catalogue"}
    <div class="st-navigator__catalogue">{@render list(w.children)}</div>
  {:else if w.kind === "search"}
    <Search size="md" fluid label={w.label} placeholder={w.label} clearLabel={w.clearLabel}
      bind:value={() => w.value, (text) => dispatch({ ...w.action, text })} />
  {:else if w.kind === "status"}
    <div class="st-navigator__status" role="status" data-loading={w.busy || undefined}>
      <p>{w.text}</p>
      {#if w.button}{@render button(w.button)}{/if}
    </div>
  {:else if w.kind === "path"}
    <nav aria-label={w.label} class="st-navigator__path">
      <ol>
        {#each w.steps as step}
          <li>{@render button(step)}<Icon name="chevron-right" size={14} /></li>
        {/each}
        <li aria-current="page">{w.current}</li>
      </ol>
    </nav>
  {:else if w.kind === "fold"}
    <div class="st-navigator__fold">
      {#if Array.from(w.label).length <= 15}
        <Button size="sm" variant="ghost" aria-expanded={w.expanded} onclick={() => dispatch(w.action)}>
          {w.label}<Icon name={w.expanded ? "chevron-up" : "chevron-down"} size={16} />
        </Button>
      {:else}
        <span class="st-navigator__named-action">
          <span aria-hidden="true">{w.label}</span>
          <IconButton size="sm" aria-label={w.label} aria-expanded={w.expanded} onclick={() => dispatch(w.action)}>
            <Icon name={w.expanded ? "chevron-up" : "chevron-down"} />
          </IconButton>
        </span>
      {/if}
      {#if w.expanded}<div class="st-navigator__stack">{@render list(w.children)}</div>{/if}
    </div>
  {:else if w.kind === "quote"}
    <figure class="st-navigator__quote">
      <blockquote>{w.excerpt}</blockquote>
      <figcaption>{w.place} · {w.precision}
        {#if w.source}{@render button(w.source)}{/if}
        {#if w.reason}<span>{w.reason}</span>{/if}
      </figcaption>
    </figure>
  {:else if w.kind === "slot"}
    {@render renderSource?.(w.passage)}
  {:else if w.kind === "fields"}
    <dl class="st-navigator__fields">
      {#each w.entries as field}
        <div>
          <dt>{field.label}</dt>
          <dd class="st-navigator__stack">{@render list(field.content)}</dd>
        </div>
      {/each}
    </dl>
  {:else if w.kind === "line"}
    <div class="st-navigator__line st-navigator__stack" data-rejected={w.rejected || undefined}>
      <span>{w.sentence}</span>
      {@render list(w.children)}
    </div>
  {:else if w.kind === "group"}
    <section class="st-navigator__group">
      <div class="st-navigator__group-head">
        <IconButton size="sm" aria-label={`${w.label}, ${w.directionLabel}, ${w.count}`}
          aria-expanded={w.expanded} onclick={() => dispatch(w.action)}>
          <Icon name={w.expanded ? "chevron-up" : "chevron-down"} />
        </IconButton>
        <div class="st-navigator__group-summary">
          <h3><Icon name={w.direction === "out" ? "arrow-up-right" : "arrow-left"} size={16} /> {w.label}</h3>
          <p>{w.directionLabel}{#if w.otherType} · {@render sign(w.otherTypeSign)} {w.otherType}{/if} · <strong>{w.count}</strong></p>
          <p>{[w.objects, w.rejected].filter(Boolean).join(" · ")}</p>
          <ul class="st-navigator__states">
            {#each w.states as entry}
              <li>{@render mark(entry.mark)} <span class="st-navigator__count">{entry.count}</span></li>
            {/each}
          </ul>
        </div>
      </div>
      {#if w.expanded}<div class="st-navigator__stack">{@render list(w.children)}</div>{/if}
    </section>
  {:else if w.kind === "table"}
    <!-- svelte-ignore a11y_no_noninteractive_tabindex (keyboard scrolling for wide tables) -->
    <div class="st-navigator__table-scroll" role="region" aria-label={w.label} tabindex="0">
      <table aria-label={w.label}>
        <thead><tr>
          {#each w.columns as column}
            <th scope="col" aria-sort={column.order}>
              {#if column.sort}{@render button(column.sort)}{:else}{column.label}{/if}
            </th>
          {/each}
        </tr></thead>
        <tbody>
          {#each w.rows as row}
            <tr>{#each row.cells as cell}<td>{@render list(cell)}</td>{/each}</tr>
          {/each}
        </tbody>
      </table>
    </div>
  {:else if w.kind === "filters"}
    <fieldset class="st-navigator__filters">
      <legend>{w.label}</legend>
      {#each w.fields as field (field.id)}
        {#if field.options}
          {@const options = field.options}
          <Select label={field.label}
            value={String(options.findIndex(option => option.value === filterValue(w, field.id)))}
            onchange={(event) => filter(w, field.id, options[Number(event.currentTarget.value)]?.value)}>
            <option value="-1">{w.all}</option>
            {#each options as option, index}<option value={String(index)}>{option.label}</option>{/each}
          </Select>
        {:else}
          <Search label={field.label} placeholder={field.label} clearLabel={w.clearLabel}
            bind:value={() => String(filterValue(w, field.id) ?? ""), (value) => filter(w, field.id, value || undefined)} />
        {/if}
      {/each}
    </fieldset>
  {:else if w.kind === "layout"}
    {@const layout = w}
    <div class="st-navigator__layout">
      {#snippet rail()}
        <aside class="st-navigator__rail st-navigator__stack">{@render list(layout.rail)}</aside>
      {/snippet}
      {#snippet centre()}
        <section class="st-navigator__centre st-navigator__stack">{@render list(layout.centre)}</section>
      {/snippet}
      {#snippet detail()}
        <section class="st-navigator__detail st-navigator__stack">{@render list(layout.detail)}</section>
      {/snippet}
      {#snippet neighbours()}
        {@render centre()}
        {@render rail()}
      {/snippet}
      <div class="st-navigator__trail">{@render list(layout.path)}</div>
      {#if narrow}
        <Tabs label={layout.tabs.label} activeValue={layout.tabs.selected} controlled
          items={layout.tabs.tabs.map(item => ({
            value: item.tab, label: item.button.label, content: item.tab === "record" ? detail : neighbours,
          }))}
          onchange={(value) => { if (typeof value === "string") selectTab(layout.tabs, value); }}
          onkeydown={(event) => moveTab(event, layout.tabs)} />
      {:else}
        <div class="st-navigator__panes">
          {@render rail()}
          {@render centre()}
          {@render detail()}
        </div>
      {/if}
    </div>
  {/if}
{/snippet}

{#snippet list(items: NavigatorWidget[])}
  {#each items as item}{@render draw(item)}{/each}
{/snippet}

<div class="st-navigator__stack">
  {#each widgets as widget, index (widget.kind === "search" && widget.action.type === "search" ? "search" : index)}
    {@render draw(widget)}
  {/each}
</div>
