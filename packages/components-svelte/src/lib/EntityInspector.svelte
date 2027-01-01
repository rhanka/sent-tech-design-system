<script lang="ts" module>
  import type { Snippet } from "svelte";
  import type { ExplorerLinkRef, InspectorEntity } from "@sentropic/diagram-canvas";

  export type InspectorLabels = {
    /** Said when no entity is selected. */
    empty: string;
    properties: string;
    provenance: string;
    slides: string;
    workbooks: string;
    neighbours: string;
    views?: string;
    /** Accessible name of the close button. */
    close: string;
    /** Direction marker of a neighbour link, as display text. */
    directionIn: string;
    directionOut: string;
    /** Appended to an external link's accessible name. */
    externalHint: string;
  };

  export const DEFAULT_INSPECTOR_LABELS: InspectorLabels = {
    empty: "Select an entity to inspect it.",
    properties: "Properties",
    provenance: "Provenance",
    slides: "Slides",
    workbooks: "Workbooks",
    neighbours: "Neighbours",
    views: "Views",
    close: "Close the inspector",
    directionIn: "incoming",
    directionOut: "outgoing",
    externalHint: "opens in a new tab"
  };
</script>

<script lang="ts">
  import { isExplorerHrefAllowed } from "@sentropic/diagram-canvas";
  import IconButton from "./IconButton.svelte";
  import { X } from "./lucide/index.js";

  type EntityInspectorProps = {
    /** The projected entity. `undefined` renders the labelled empty state. */
    entity?: InspectorEntity;
    /**
     * A link or a neighbour was activated. Neighbours carry `entityId`; links
     * carry `href` (already scheme-filtered by the canvas projector).
     */
    onNavigate?: (target: { entityId: string } | { href: string; external?: boolean }) => void;
    onClose?: () => void;
    labels?: Partial<InspectorLabels>;
    /** Extra sections appended after provenance. */
    children?: Snippet;
    class?: string;
  };

  let { entity, onNavigate, onClose, labels, children, class: className }: EntityInspectorProps = $props();

  const t = $derived({ ...DEFAULT_INSPECTOR_LABELS, ...labels });
  const uid = $props.id();

  const isExternal = (href: string): boolean => !href.startsWith("#");

  /**
   * A link is painted as an anchor only when the canvas projector would have
   * allowed it. The projector already drops refused schemes AND reports them, so
   * this is the last line of defence, not a second validation pass: a host that
   * hand-builds a model cannot smuggle a `javascript:` href into a link.
   */
  const linkHref = (href: string | undefined): string | undefined =>
    href !== undefined && isExplorerHrefAllowed(href) ? href : undefined;
</script>

<div class={["st-entityInspector", className].filter(Boolean).join(" ")}>
  {#if entity}
    <header class="st-entityInspector__header">
      <div class="st-entityInspector__heading">
        <h2 class="st-entityInspector__title">{entity.title}</h2>
        {#if entity.kindLabel}
          {#if entity.kindEntityId && onNavigate}
            {@const entityId = entity.kindEntityId}
            <button type="button" class="st-entityInspector__kind st-entityInspector__kindLink"
              data-inspector-kind="" onclick={() => onNavigate?.({ entityId })}>{entity.kindLabel}</button>
          {:else}
            <span class="st-entityInspector__kind" data-inspector-kind="">{entity.kindLabel}</span>
          {/if}
        {/if}
      </div>
      {#if onClose}
        <IconButton aria-label={t.close} size="sm" variant="ghost" onclick={onClose}>
          <X size={16} strokeWidth={2} aria-hidden="true" />
        </IconButton>
      {/if}
    </header>

    <div class="st-entityInspector__body">
      {#if entity.detail}
        <p class="st-entityInspector__detail" data-inspector-detail="">{entity.detail}</p>
      {/if}

      {#if entity.properties.length > 0}
        <section class="st-entityInspector__section" aria-labelledby={`${uid}-properties`}>
          <h3 class="st-entityInspector__sectionTitle" id={`${uid}-properties`}>{t.properties}</h3>
          <dl class="st-entityInspector__properties" data-inspector-properties="">
            {#each entity.properties as property, index (index)}
              <div class="st-entityInspector__property">
                <dt>{property.label}</dt>
                <dd>
                  {property.value}
                  {#if property.source}
                    <div data-inspector-property-source="">{@render reference(property.source)}</div>
                  {/if}
                </dd>
              </div>
            {/each}
          </dl>
        </section>
      {/if}

      {#if entity.provenance.length > 0}
        <section class="st-entityInspector__section" aria-labelledby={`${uid}-provenance`}>
          <h3 class="st-entityInspector__sectionTitle" id={`${uid}-provenance`}>{t.provenance}</h3>
          <ul class="st-entityInspector__links" data-inspector-provenance="">
            {#each entity.provenance as ref, index (index)}
              <li>{@render reference(ref)}</li>
            {/each}
          </ul>
        </section>
      {/if}

      {#if entity.slideRefs.length > 0}
        <section class="st-entityInspector__section" aria-labelledby={`${uid}-slides`}>
          <h3 class="st-entityInspector__sectionTitle" id={`${uid}-slides`}>{t.slides}</h3>
          <ul class="st-entityInspector__links" data-inspector-slides="">
            {#each entity.slideRefs as ref, index (index)}
              {@const href = linkHref(ref.href)}
              <li>
                {#if href}
                  <a class="st-entityInspector__link" {href} onclick={() => onNavigate?.({ href })}>{ref.label}</a>
                {:else}
                  <span class="st-entityInspector__linkLabel" data-inspector-unlinked="">{ref.label}</span>
                {/if}
              </li>
            {/each}
          </ul>
        </section>
      {/if}

      {#if entity.workbookRefs.length > 0}
        <section class="st-entityInspector__section" aria-labelledby={`${uid}-workbooks`}>
          <h3 class="st-entityInspector__sectionTitle" id={`${uid}-workbooks`}>{t.workbooks}</h3>
          <ul class="st-entityInspector__links" data-inspector-workbooks="">
            {#each entity.workbookRefs as ref, index (index)}
              {@const href = linkHref(ref.href)}
              <li>
                {#if href}
                  <a class="st-entityInspector__link" {href} onclick={() => onNavigate?.({ href })}>{ref.label}</a>
                {:else}
                  <span class="st-entityInspector__linkLabel" data-inspector-unlinked="">{ref.label}</span>
                {/if}
              </li>
            {/each}
          </ul>
        </section>
      {/if}

      {#if entity.views?.length}
        <section class="st-entityInspector__section" aria-labelledby={`${uid}-views`}>
          <h3 class="st-entityInspector__sectionTitle" id={`${uid}-views`}>{t.views}</h3>
          <ul class="st-entityInspector__links" data-inspector-views="">
            {#each entity.views as ref, index (index)}
              <li>{@render reference(ref)}</li>
            {/each}
          </ul>
        </section>
      {/if}

      {#if entity.neighbours.length > 0}
        <section class="st-entityInspector__section" aria-labelledby={`${uid}-neighbours`}>
          <h3 class="st-entityInspector__sectionTitle" id={`${uid}-neighbours`}>{t.neighbours}</h3>
          <ul class="st-entityInspector__neighbours" data-inspector-neighbours="">
            {#each entity.neighbours as neighbour, index (index)}
              <li>
                <button
                  type="button"
                  class="st-entityInspector__neighbour"
                  data-inspector-neighbour={neighbour.entityId}
                  onclick={() => onNavigate?.({ entityId: neighbour.entityId })}
                >
                  <span class="st-entityInspector__neighbourDirection" aria-hidden="true">
                    {neighbour.direction === "in" ? "←" : "→"}
                  </span>
                  <span class="st-entityInspector__srOnly">
                    {neighbour.direction === "in" ? t.directionIn : t.directionOut}
                  </span>
                  <span class="st-entityInspector__neighbourLabel">
                    {neighbour.label}
                  </span>
                  {#if neighbour.linkLabel !== undefined}
                    <!-- The edge that leads there, as a hint: the button's name
                         must say WHERE it goes before it says HOW. -->
                    <span class="st-entityInspector__neighbourLink">{neighbour.linkLabel}</span>
                  {/if}
                </button>
              </li>
            {/each}
          </ul>
        </section>
      {/if}

      <span class="st-entityInspector__srOnly" id={`${uid}-external`}>{t.externalHint}</span>
      {@render children?.()}
    </div>
  {:else}
    <p class="st-entityInspector__empty" role="status">{t.empty}</p>
    {@render children?.()}
  {/if}
</div>

{#snippet reference(ref: ExplorerLinkRef)}
  {@const href = linkHref(ref.href)}
  {@const anchorHref = linkHref(ref.anchor?.href)}
  {#if href}
    <a class="st-entityInspector__link" {href}
      target={isExternal(href) ? "_blank" : undefined}
      rel={isExternal(href) ? "noreferrer noopener" : undefined}
      aria-describedby={isExternal(href) ? `${uid}-external` : undefined}
      onclick={() => onNavigate?.({ href, external: isExternal(href) })}
    >{ref.label}</a>
  {:else}
    <span class="st-entityInspector__linkLabel" data-inspector-unlinked="">{ref.label}</span>
  {/if}
  {#if ref.anchor}
    {#if anchorHref}
      <a class="st-entityInspector__anchor" href={anchorHref} onclick={() => onNavigate?.({ href: anchorHref })}>{ref.anchor.label}</a>
    {:else}
      <span class="st-entityInspector__anchor">{ref.anchor.label}</span>
    {/if}
  {/if}
{/snippet}

<style>
  .st-entityInspector {
    color: var(--st-semantic-text-primary);
    display: flex;
    flex-direction: column;
    min-block-size: 0;
  }

  .st-entityInspector__header {
    align-items: start;
    border-block-end: 1px solid var(--st-semantic-border-subtle);
    display: flex;
    gap: var(--st-spacing-3, 0.75rem);
    justify-content: space-between;
    padding: var(--st-spacing-3, 0.75rem) var(--st-spacing-4, 1rem);
  }

  .st-entityInspector__heading {
    min-inline-size: 0;
  }

  .st-entityInspector__title {
    font-size: 1rem;
    line-height: 1.3;
    margin: 0;
    overflow-wrap: anywhere;
  }

  .st-entityInspector__kind {
    color: var(--st-semantic-text-secondary);
    display: inline-block;
    font-size: 0.75rem;
    letter-spacing: 0.04em;
    margin-block-start: var(--st-spacing-1, 0.25rem);
    text-transform: uppercase;
  }

  .st-entityInspector__kindLink {
    background: none;
    border: 0;
    color: var(--st-semantic-action-primary);
    cursor: pointer;
    padding: 0;
    text-align: start;
    text-decoration: underline;
  }

  .st-entityInspector__body {
    display: flex;
    flex-direction: column;
    gap: var(--st-spacing-4, 1rem);
    min-block-size: 0;
    overflow: auto;
    padding: var(--st-spacing-4, 1rem);
  }

  .st-entityInspector__detail {
    font-size: 0.875rem;
    line-height: 1.5;
    margin: 0;
  }

  .st-entityInspector__section {
    display: flex;
    flex-direction: column;
    gap: var(--st-spacing-2, 0.5rem);
  }

  .st-entityInspector__sectionTitle {
    color: var(--st-semantic-text-secondary);
    font-size: 0.75rem;
    font-weight: 600;
    letter-spacing: 0.04em;
    margin: 0;
    text-transform: uppercase;
  }

  .st-entityInspector__properties {
    display: grid;
    gap: var(--st-spacing-2, 0.5rem);
    margin: 0;
  }

  .st-entityInspector__property {
    display: grid;
    gap: 2px;
    grid-template-columns: minmax(6rem, 40%) 1fr;
  }

  .st-entityInspector__property dt {
    color: var(--st-semantic-text-secondary);
    font-size: 0.8125rem;
  }

  .st-entityInspector__property dd {
    font-size: 0.875rem;
    margin: 0;
    overflow-wrap: anywhere;
  }

  .st-entityInspector__links,
  .st-entityInspector__neighbours {
    display: flex;
    flex-direction: column;
    gap: var(--st-spacing-1, 0.25rem);
    list-style: none;
    margin: 0;
    padding: 0;
  }

  .st-entityInspector__link,
  .st-entityInspector__anchor,
  .st-entityInspector__linkLabel {
    font-size: 0.875rem;
  }

  .st-entityInspector__link {
    color: var(--st-semantic-action-primary);
    text-decoration: underline;
  }

  .st-entityInspector__anchor {
    color: var(--st-semantic-text-secondary);
    margin-inline-start: var(--st-spacing-2, 0.5rem);
  }

  .st-entityInspector__neighbour {
    align-items: baseline;
    background: none;
    border: 1px solid transparent;
    border-radius: var(--st-radius-md, 0.375rem);
    color: var(--st-semantic-text-primary);
    cursor: pointer;
    display: flex;
    gap: var(--st-spacing-2, 0.5rem);
    inline-size: 100%;
    padding: var(--st-spacing-1, 0.25rem) var(--st-spacing-2, 0.5rem);
    text-align: start;
  }

  .st-entityInspector__neighbour:hover {
    background: var(--st-component-control-hoverBackground, var(--st-semantic-surface-subtle));
  }

  .st-entityInspector__neighbour:focus-visible {
    outline: 2px solid var(--st-semantic-border-interactive);
    outline-offset: -2px;
  }

  .st-entityInspector__neighbourDirection {
    color: var(--st-semantic-text-secondary);
    flex: 0 0 auto;
  }

  .st-entityInspector__neighbourLabel {
    font-size: 0.875rem;
  }

  .st-entityInspector__neighbourLink {
    color: var(--st-semantic-text-secondary);
    font-size: 0.75rem;
    margin-inline-start: auto;
  }

  .st-entityInspector__empty {
    color: var(--st-semantic-text-secondary);
    font-size: 0.875rem;
    margin: 0;
    padding: var(--st-spacing-4, 1rem);
  }

  .st-entityInspector__srOnly {
    block-size: 1px;
    clip-path: inset(50%);
    inline-size: 1px;
    overflow: hidden;
    position: absolute;
    white-space: nowrap;
  }
</style>
