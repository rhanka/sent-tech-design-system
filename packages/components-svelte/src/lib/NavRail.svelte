<script lang="ts" module>
  import type { Snippet } from "svelte";

  export interface NavRailItem {
    id: string;
    label: string;
    href?: string;
    active?: boolean;
    disabled?: boolean;
    badge?: string | number;
    icon?: Snippet;
    indicator?: Snippet;
    description?: string;
  }

  export interface NavRailProps {
    items?: NavRailItem[];
    iconOnly?: boolean;
    label?: string;
    activeItemId?: string;
    /** Icon shortcuts also pass the activation event for keyboard focus transfer. */
    onItemSelect?: (id: string, event?: MouseEvent) => void;
    footer?: Snippet;
    children?: Snippet;
    class?: string;
  }
</script>

<script lang="ts">
  import IconButton from "./IconButton.svelte";

  let {
    items = [],
    iconOnly = false,
    label = "Primary navigation",
    activeItemId,
    onItemSelect,
    footer,
    children,
    class: className
  }: NavRailProps = $props();

  const classes = $derived(["st-navRail", className].filter(Boolean).join(" "));
  let rail: HTMLElement;
  const uid = $props.id();
  export function focusItem(id: string) {
    const index = items.findIndex(item => item.id === id);
    rail.querySelectorAll<HTMLElement>(".st-navRail__item")[index]?.focus();
  }

  function isActive(item: NavRailItem) {
    return item.active === true || item.id === activeItemId;
  }

  function itemAttributes(item: NavRailItem) {
    return {
      title: item.label,
      "aria-current": isActive(item) ? "page" as const : undefined,
      "aria-describedby": item.description ? `${uid}-state-${item.id}` : undefined,
      onclick: (event: MouseEvent) => {
        if (item.disabled) return;
        if (iconOnly) onItemSelect?.(item.id, event);
        else onItemSelect?.(item.id);
      }
    };
  }
</script>

{#snippet content(item: NavRailItem)}
  {#if item.icon}<span class="st-navRail__icon">{@render item.icon()}</span>{/if}
  {#if !iconOnly}<span class="st-navRail__label">{item.label}</span>{/if}
  {#if item.indicator}<span class="st-navRail__indicator" aria-hidden="true">{@render item.indicator()}</span>{/if}
  {#if item.description}<span hidden id={`${uid}-state-${item.id}`}>{item.description}</span>{/if}
  {#if item.badge != null}<span class="st-navRail__badge">{item.badge}</span>{/if}
{/snippet}
<nav bind:this={rail} class={classes} class:st-navRail--icons={iconOnly} aria-label={label}>
  <div class="st-navRail__items">
    {#each items as item (item.id)}
      {@const attributes = itemAttributes(item)}
      {#if iconOnly}
        <IconButton
          {...attributes}
          {...item.href && !item.disabled ? { href: item.href } : { disabled: item.disabled }}
          class="st-navRail__item"
          size="sm"
          variant="ghost"
          aria-label={item.label}
        >
          {@render content(item)}
        </IconButton>
      {:else if item.href && !item.disabled}
        <a {...attributes} class="st-navRail__item" class:st-navRail__item--active={isActive(item)} href={item.href}>
          {@render content(item)}
        </a>
      {:else}
        <button {...attributes} class="st-navRail__item" class:st-navRail__item--active={isActive(item)} type="button" disabled={item.disabled}>
          {@render content(item)}
        </button>
      {/if}
    {/each}
    {@render children?.()}
  </div>
  {#if footer}
    <footer class="st-navRail__footer">{@render footer()}</footer>
  {/if}
</nav>

<style>
  .st-navRail {
    align-items: stretch;
    background: var(--st-component-navRail-surface, var(--st-semantic-surface-raised));
    color: var(--st-semantic-text-primary);
    display: grid;
    grid-template-rows: 1fr auto;
    block-size: 100%;
    inline-size: var(--st-component-navRail-width, 4.5rem);
    padding: var(--st-spacing-2, 0.5rem);
  }

  .st-navRail__items,
  .st-navRail__footer {
    align-items: center;
    display: flex;
    flex-direction: column;
    gap: var(--st-spacing-2, 0.5rem);
  }

  .st-navRail__items {
    min-block-size: 0;
    overflow-y: auto;
  }

  .st-navRail__item:where(:not(.st-iconButton)) {
    align-items: center;
    background: transparent;
    border: 1px solid transparent;
    border-radius: var(--st-radius-md, 0.375rem);
    color: var(--st-semantic-text-secondary);
    cursor: pointer;
    display: inline-flex;
    flex-direction: column;
    font: inherit;
    gap: var(--st-spacing-1, 0.25rem);
    inline-size: 100%;
    min-block-size: 3.25rem;
    padding: var(--st-spacing-2, 0.5rem);
    position: relative;
    text-align: center;
    text-decoration: none;
  }

  .st-navRail__item:where(:not(.st-iconButton)):hover,
  .st-navRail__item--active {
    background: var(--st-component-navRail-activeBackground, var(--st-semantic-surface-subtle));
    color: var(--st-semantic-text-primary);
  }

  .st-navRail__item--active {
    border-color: var(--st-component-navRail-activeBorder, var(--st-semantic-border-strong));
  }

  .st-navRail__item:where(:not(.st-iconButton)):disabled {
    cursor: not-allowed;
    opacity: 0.5;
  }
  .st-navRail--icons {
    inline-size: var(--st-component-navRail-iconOnlyWidth, 3rem);
    padding: 0;
  }

  .st-navRail--icons .st-navRail__items,
  .st-navRail--icons .st-navRail__footer {
    gap: var(--st-spacing-1, .25rem);
    padding-block: .4375rem;
  }

  /* Keep targets disjoint. A touch screen (including a hybrid laptop) needs
     44px between centres. A mouse-only rail can use the denser 36px pitch. */
  @media (any-pointer: coarse) {
    .st-navRail--icons .st-navRail__items,
    .st-navRail--icons .st-navRail__footer {
      gap: .75rem;
    }
  }
  @media not (any-pointer: coarse) {
    .st-navRail--icons :global(.st-navRail__item)::before {
      min-height: calc(var(--st-component-iconButton-smSize, 2rem) + var(--st-spacing-1, .25rem));
    }
  }

  .st-navRail--icons .st-navRail__icon { display: flex; }
  .st-navRail--icons .st-navRail__icon :global(svg) { inline-size: 1rem; block-size: 1rem; }
  .st-navRail__indicator { position: absolute; inset-block-start: .375rem; inset-inline-end: .25rem; display: flex; }
  .st-navRail--icons .st-navRail__indicator { inset-block-start: -3px; inset-inline-end: -4px; }

  .st-navRail__label {
    font-size: 0.6875rem;
    font-weight: 650;
    line-height: 1.1;
  }

  .st-navRail__badge {
    background: var(--st-component-navRail-badgeBackground, var(--st-semantic-surface-inverse));
    border-radius: 999px;
    color: var(--st-semantic-text-inverse);
    font-size: 0.625rem;
    line-height: 1;
    padding: 0.125rem 0.3rem;
    position: absolute;
    right: 0.25rem;
    top: 0.25rem;
  }
</style>
