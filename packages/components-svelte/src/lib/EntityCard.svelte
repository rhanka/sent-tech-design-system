<script lang="ts" module>
  import type {
    EntityCardBadge,
    EntityCardModel,
    EntityCardRow,
    EntityCardVariant,
    HoverForFn,
    HoverResult
  } from "@sentropic/diagram-canvas";

  export type EntityCardLabels = {
    /** Overflow row text: "+23 more". */
    moreRows: (hiddenCount: number) => string;
    expandGroup: (label: string) => string;
    collapseGroup: (label: string) => string;
    expandFold: string;
    collapseFold: string;
    /** Accessible name of the card's row list. */
    rows: string;
    /** Accessible description of a key badge: "primary key". */
    badges: Record<EntityCardBadge, string>;
  };

  export const DEFAULT_ENTITY_CARD_LABELS: EntityCardLabels = {
    moreRows: (hiddenCount) => `+${hiddenCount} more`,
    expandGroup: (label) => `Expand ${label}`,
    collapseGroup: (label) => `Collapse ${label}`,
    expandFold: "Expand the entity card",
    collapseFold: "Collapse the entity card",
    rows: "Attributes",
    badges: {
      PK: "primary key",
      FK: "foreign key",
      UK: "unique key",
      AK: "alternate key",
      NN: "not null",
      "?": "nullable"
    }
  };

  export type { EntityCardModel, EntityCardRow, EntityCardVariant };
</script>

<script lang="ts">
  import { ENTITY_CARD_GEOMETRY, ENTITY_CARD_INDENT_STEP } from "@sentropic/diagram-canvas";
  import HoverCard from "./HoverCard.svelte";

  type EntityCardProps = {
    /** The measured card, from `measureEntityCard()` in diagram-canvas. */
    model: EntityCardModel;
    variant: EntityCardVariant;
    selected?: boolean;
    highlighted?: boolean;
    dimmed?: boolean;
    onToggleGroup?: (groupId: string, collapsed: boolean) => void;
    /** Whole-card fold, driven by the header's fold button. */
    onToggleFold?: (collapsed: boolean) => void;
    /** §1.C: the overflow row expands in place; without it the row is a caption. */
    onExpandOverflow?: () => void;
    /** Occurrence hover lookup (design §1.E). Only wired when both are given. */
    hoverFor?: HoverForFn;
    occurrence?: string;
    labels?: Partial<EntityCardLabels>;
    class?: string;
  } & (
    | { entityId: string; onSelect?: (entityId: string) => void }
    | { entityId?: undefined; onSelect?: () => void }
  );

  let {
    model,
    variant,
    selected = false,
    highlighted = false,
    dimmed = false,
    onToggleGroup,
    onToggleFold,
    onExpandOverflow,
    hoverFor,
    occurrence,
    labels,
    class: className,
    ...selection
  }: EntityCardProps = $props();

  function selectEntity() {
    if (selection.entityId === undefined) selection.onSelect?.();
    else selection.onSelect?.(selection.entityId);
  }

  const t = $derived({ ...DEFAULT_ENTITY_CARD_LABELS, ...labels });
  const uid = $props.id();

  /**
   * The view a variant belongs to: the hover contract addresses `view/occurrence`
   * pairs, and a card's variant is exactly the figure it is painted in.
   */
  const view = $derived(variant === "lineage" ? "lineage" : "erd");

  const hoverEnabled = $derived(hoverFor !== undefined && occurrence !== undefined);

  /**
   * §1.E: `hoverFor` is called on FIRST hover/focus of an occurrence, never for
   * every card a figure mounts — 44 mounted cards must not cost 44 lookups. The
   * answers are cached per occurrence for the lifetime of the card.
   */
  const hoverCache = new Map<string, HoverResult>();
  let hoverPayload = $state<HoverResult>({ described: false });

  const resolveHover = (target: EventTarget | null): void => {
    if (hoverFor === undefined || occurrence === undefined) return;
    if (!(target instanceof Element)) return;
    const rowId = target
      .closest<HTMLElement>("[data-row-id]")
      ?.getAttribute("data-row-id");
    const key = rowId === null || rowId === undefined ? occurrence : `${occurrence}/${rowId}`;
    const cached = hoverCache.get(key);
    if (cached !== undefined) {
      hoverPayload = cached;
      return;
    }
    const resolved = hoverFor(view, key);
    hoverCache.set(key, resolved);
    hoverPayload = resolved;
  };

  // Same separator as the SVG painter (`badgeText` in canvas), so the two paints
  // of one model cannot disagree about a row.
  const badgeText = (badges: readonly EntityCardBadge[]): string => badges.join("/");

  /**
   * The measured lattice, declared on the card root as custom properties. The
   * CSS reads these numbers, so the DOM twin cannot drift from the model it was
   * measured from (`header + rows × pitch` is `model.height`, exactly).
   */
  const latticeStyle = $derived(
    [
      `--st-entityCard-width: ${model.width}px`,
      `--st-entityCard-fontSize: ${ENTITY_CARD_GEOMETRY.fontSize}px`,
      `--st-entityCard-titleFontSize: ${model.header.titleFontSize}px`,
      `--st-entityCard-foldWidth: ${ENTITY_CARD_GEOMETRY.titleFontSize}px`,
      `--st-entityCard-kindWidth: ${model.header.kindWidth}px`,
      `--st-entityCard-gap: ${ENTITY_CARD_GEOMETRY.badgeGap}px`,
      `--st-entityCard-headerHeight: ${model.headerHeight}px`,
      `--st-entityCard-rowHeight: ${ENTITY_CARD_GEOMETRY.rowHeight}px`,
      `--st-entityCard-padding: ${ENTITY_CARD_GEOMETRY.padding}px`,
      `--st-entityCard-indentStep: ${ENTITY_CARD_INDENT_STEP}px`,
      `--st-entityCard-keyWidth: ${model.keyWidth}px`
    ].join("; ")
  );

  /** The indent LEVEL is data; the step and the inset are measured geometry. */
  const indentStyle = (indent: number): string => `--st-entityCard-indent: ${indent}`;

  const classes = $derived(
    [
      "st-entityCard",
      `st-entityCard--${variant}`,
      selected && "st-entityCard--selected",
      highlighted && "st-entityCard--highlighted",
      dimmed && "st-entityCard--dimmed",
      className
    ]
      .filter(Boolean)
      .join(" ")
  );
</script>

{#snippet attributeRow(row: Extract<EntityCardRow, { kind: "attribute" }>)}
  <div
    class="st-entityCard__row st-entityCard__row--attribute"
    data-entity-card-row="attribute"
    data-row-id={row.id}
    data-row-indent={row.indent}
    data-row-nested={row.indent > 0 ? "true" : undefined}
    style={indentStyle(row.indent)}
  >
    {#if row.badges.length > 0}
      <span
        class="st-entityCard__badges"
        data-entity-card-badges=""
        title={row.badges.map((badge) => t.badges[badge]).join(", ")}>{badgeText(row.badges)}</span
      >
    {:else}
      <!-- The key column is reserved on EVERY row: names line up in one column,
           exactly as the painter paints them, and no badge ever sits under the
           name it labels. -->
      <span class="st-entityCard__badges" data-entity-card-badges="" aria-hidden="true"></span>
    {/if}
    <span class="st-entityCard__name" data-entity-card-name="" title={row.fullName}>{row.name[0] ?? ""}</span>
    {#if row.type !== undefined && row.type[0] !== undefined}
      <span class="st-entityCard__type" data-entity-card-type="" title={row.fullType}>{row.type[0]}</span>
    {/if}
  </div>
{/snippet}

{#snippet cardBody(card: EntityCardModel)}
  <div class="st-entityCard__body" data-entity-card-body="" role="group" aria-label={t.rows}>
    {#each card.rows as row, index (row.kind === "overflow" ? `overflow-${index}` : row.id)}
      {#if row.kind === "attribute"}
        {@render attributeRow(row)}
      {:else if row.kind === "group"}
        <button
          type="button"
          class="st-entityCard__row st-entityCard__row--group"
          data-entity-card-row="group"
          data-card-row-id={row.id}
          data-row-indent={row.indent}
          aria-expanded={!row.collapsed}
          aria-label={row.collapsed ? t.expandGroup(row.label) : t.collapseGroup(row.label)}
          style={indentStyle(row.indent)}
          onclick={() => onToggleGroup?.(row.id, !row.collapsed)}
        >
          <span class="st-entityCard__foldMark" aria-hidden="true">{row.collapsed ? "+" : "−"}</span>
          <span class="st-entityCard__groupLabel" data-entity-card-group-label="">{row.label}</span>
          <span class="st-entityCard__groupCount" data-entity-card-group-count="">{row.childCount}</span>
        </button>
      {:else if row.kind === "subtype"}
        <!-- A subtype owns its rows: the band and the rows under it are stacked
             here, one lattice row each, so the wrapper is exactly
             `rowHeight × (1 + children)` — the height the measurer added. -->
        <div
          class="st-entityCard__row st-entityCard__row--subtype"
          data-entity-card-row="subtype"
          data-card-row-id={row.id}
          data-row-indent={row.indent}
          style={indentStyle(row.indent)}
        >
          {#if variant === "erd-barker"}
            <span class="st-entityCard__subtypeBox" data-entity-card-subtype-box="" aria-hidden="true"></span>
          {/if}
          <span class="st-entityCard__subtypeLabel" data-entity-card-subtype-label="">{row.label}</span>
          {#each row.rows as child (child.kind === "overflow" ? `overflow-${child.hiddenCount}` : child.id)}
            {#if child.kind === "attribute"}
              {@render attributeRow(child)}
            {/if}
          {/each}
        </div>
      {:else if onExpandOverflow}
        <!-- §1.C: the overflow row expands in place — a control, not a caption. -->
        <div
          class="st-entityCard__row st-entityCard__row--overflow"
          data-entity-card-row="overflow"
          data-row-hidden-count={row.hiddenCount}
        >
          <button
            type="button"
            class="st-entityCard__overflowButton"
            data-entity-card-overflow-expand=""
            aria-expanded="false"
            onclick={onExpandOverflow}
          >
            <span data-entity-card-overflow="">{t.moreRows(row.hiddenCount)}</span>
          </button>
        </div>
      {:else}
        <div class="st-entityCard__row st-entityCard__row--overflow" data-entity-card-row="overflow" data-row-hidden-count={row.hiddenCount}>
          <span data-entity-card-overflow="">{t.moreRows(row.hiddenCount)}</span>
        </div>
      {/if}
    {/each}
  </div>
{/snippet}

{#snippet card(card: EntityCardModel)}
  <div
    class={classes}
    data-entity-card-variant={variant}
    data-entity-card-width={card.width}
    data-entity-card-height={card.height}
    data-entity-card-collapsed={card.collapsed}
    data-entity-card=""
    role="group"
    aria-labelledby={`${uid}-title`}
    style={latticeStyle}
    onpointerover={(event) => resolveHover(event.target)}
    onfocusin={(event) => resolveHover(event.target)}
  >
    <header class="st-entityCard__header" data-entity-card-header="">
      {#if selection.onSelect}
        <button type="button" class="st-entityCard__titleButton" id={`${uid}-title`} aria-label={card.title} data-entity-card-select="" onclick={selectEntity}>
          <span class="st-entityCard__title" data-entity-card-title="" title={card.title}>{card.header.title}</span>
        </button>
      {:else}
        <h3 aria-label={card.title} class="st-entityCard__title" id={`${uid}-title`} data-entity-card-title="" title={card.title}>{card.header.title}</h3>
      {/if}
      {#if card.header.kind}
        <span class="st-entityCard__kind" data-entity-card-kind="" title={card.kindLabel}>{card.header.kind}</span>
      {/if}
      <button
        type="button"
        class="st-entityCard__fold"
        data-entity-card-fold=""
        aria-expanded={!card.collapsed}
        aria-label={card.collapsed ? t.expandFold : t.collapseFold}
        onclick={() => onToggleFold?.(!card.collapsed)}
      >
        {card.collapsed ? "+" : "−"}
      </button>
    </header>
    {#if !card.collapsed}
      {@render cardBody(card)}
    {/if}
    <span class="st-entityCard__accent" data-entity-card-accent="" aria-hidden="true"></span>
  </div>
{/snippet}

{#if hoverEnabled}
  <HoverCard payload={hoverPayload}>
    {@render card(model)}
  </HoverCard>
{:else}
  {@render card(model)}
{/if}

<style>
  .st-entityCard {
    background: var(--st-component-diagramCard-surface, var(--st-semantic-surface-raised));
    --card-border: var(--st-component-diagramCard-border, var(--st-semantic-border-subtle));
    border-radius: var(--st-component-diagramCard-radius, 0);
    color: var(--st-component-diagramCard-text, var(--st-semantic-text-primary));
    display: flex;
    flex-direction: column;
    font-family: var(--st-component-diagramCard-fontFamily, var(--st-font-sans, system-ui, sans-serif));
    font-size: var(--st-entityCard-fontSize);
    line-height: 1.2;
    inline-size: var(--st-entityCard-width, 100%);
    overflow: hidden;
    position: relative;
  }

  /* Paint the frame inside the measured box without adding border pitches. */
  .st-entityCard::after {
    border: 1px solid var(--card-border);
    border-radius: inherit;
    content: "";
    inset: 0;
    pointer-events: none;
    position: absolute;
  }

  .st-entityCard--erd-crowsfoot,
  .st-entityCard--erd-barker {
    --card-border: var(--st-semantic-border-subtle, #cbd5e1);
    font-family: var(--st-component-diagramErd-fontFamily, var(--st-font-sans, system-ui, sans-serif));
    border-radius: 0;
    color: var(--st-semantic-text-primary);
  }

  .st-entityCard--selected {
    outline: 2px solid var(--st-semantic-border-interactive);
    outline-offset: -2px;
  }

  .st-entityCard--highlighted {
    --card-border: var(--st-component-lineage-bandBorder, var(--st-semantic-border-subtle));
  }

  .st-entityCard--dimmed {
    opacity: var(--st-component-lineage-dimOpacity, 0.15);
  }

  .st-entityCard__header {
    align-items: center;
    background: var(--st-semantic-surface-subtle);
    box-sizing: border-box;
    block-size: var(--st-entityCard-headerHeight, 2.25rem);
    border-block-end: 1px solid var(--st-component-diagramCard-border, var(--st-semantic-border-subtle));
    display: flex;
    gap: var(--st-entityCard-gap);
    justify-content: space-between;
    padding-inline: var(--st-entityCard-padding, var(--st-spacing-3, 0.75rem));
  }

  .st-entityCard__header .st-entityCard__title {
    display: block;
    flex: 1;
    font-size: var(--st-entityCard-titleFontSize);
    line-height: 1.2;
    font-weight: 600;
    margin: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .st-entityCard__kind {
    color: var(--st-semantic-text-secondary);
    flex: 0 0 var(--st-entityCard-kindWidth);
    overflow: hidden;
    text-align: end;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .st-entityCard__fold {
    background: none;
    border: 0;
    color: inherit;
    cursor: pointer;
    flex: 0 0 var(--st-entityCard-foldWidth);
    font-size: var(--st-entityCard-foldWidth);
    line-height: 1;
    padding: 0;
  }

  .st-entityCard__body {
    display: flex;
    flex-direction: column;
    min-block-size: 0;
  }

  .st-entityCard button {
    min-block-size: 0;
  }

  .st-entityCard__row {
    box-sizing: border-box;
    align-items: center;
    /* The pitch is the measured one, to the pixel: a row that comes out 4 px
       taller than the model promised breaks every figure positioning the card
       from `model.height`. */
    block-size: var(--st-entityCard-rowHeight, 1.5rem);
    display: flex;
    gap: 0;
    padding-block: 0;
    padding-inline-end: var(--st-entityCard-padding, var(--st-spacing-2, 0.5rem));
    padding-inline-start: calc(
      var(--st-entityCard-indent, 0) * var(--st-entityCard-indentStep, 12px) +
        var(--st-entityCard-padding, var(--st-spacing-2, 0.5rem))
    );
  }

  .st-entityCard__row--attribute:nth-child(even) {
    background: var(--st-semantic-surface-subtle);
  }

  .st-entityCard__badges {
    color: var(--st-semantic-text-secondary);
    flex: 0 0 var(--st-entityCard-keyWidth, 0);
    white-space: nowrap;
    overflow: hidden;
  }

  .st-entityCard__name {
    flex: 0 1 auto;
    margin-inline-end: var(--st-entityCard-gap);
    min-inline-size: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .st-entityCard__type {
    color: var(--st-semantic-text-secondary);
    margin-inline-start: auto;
    white-space: nowrap;
  }

  .st-entityCard__row--group {
    background: var(--st-component-lineage-bandBackground, var(--st-semantic-surface-default));
    border: 0;
    color: inherit;
    cursor: pointer;
    text-align: start;
    inline-size: 100%;
  }

  .st-entityCard__row--group:focus-visible {
    outline: 2px solid var(--st-semantic-border-interactive);
    outline-offset: -2px;
  }

  .st-entityCard__groupLabel {
    font-weight: 600;
  }

  .st-entityCard__groupCount {
    color: var(--st-semantic-text-secondary);
    margin-inline-start: auto;
  }

  .st-entityCard__row--subtype {
    /* Not a lattice row itself: it STACKS its own label row and its children. */
    align-items: stretch;
    block-size: auto;
    flex-direction: column;
    padding-inline: 0;
    position: relative;
  }

  .st-entityCard__row--subtype .st-entityCard__row--attribute,
  .st-entityCard__subtypeLabel {
    padding-inline-start: calc(
      var(--st-entityCard-indent) * var(--st-entityCard-indentStep) +
        var(--st-entityCard-padding) + var(--st-entityCard-gap)
    );
  }

  .st-entityCard__subtypeBox {
    border: 1px solid var(--st-semantic-border-subtle, #cbd5e1);
    inset-block: 2px;
    inset-inline: calc(var(--st-entityCard-indent) * var(--st-entityCard-indentStep) + var(--st-entityCard-padding)) var(--st-entityCard-padding);
    pointer-events: none;
    position: absolute;
  }

  .st-entityCard__subtypeLabel {
    align-items: center;
    block-size: var(--st-entityCard-rowHeight, 1.5rem);
    display: flex;
    font-style: italic;
  }

  .st-entityCard__row--overflow {
    color: var(--st-semantic-text-secondary);
  }

  .st-entityCard__overflowButton {
    background: none;
    border: 0;
    color: inherit;
    cursor: pointer;
    font: inherit;
    inline-size: 100%;
    padding: 0;
    text-align: start;
  }

  .st-entityCard__overflowButton:focus-visible {
    outline: 2px solid var(--st-semantic-border-interactive);
    outline-offset: -2px;
  }

  .st-entityCard__titleButton {
    background: none;
    border: 0;
    color: inherit;
    cursor: pointer;
    flex: 1;
    font: inherit;
    min-inline-size: 0;
    padding: 0;
    text-align: start;
  }

  .st-entityCard__titleButton:focus-visible {
    outline: 2px solid var(--st-semantic-border-interactive);
    outline-offset: 2px;
  }

  .st-entityCard__accent {
    background: var(--st-semantic-border-strong, #94a3b8);
    block-size: 100%;
    inline-size: var(--st-component-diagramErd-accentWidth, 0.5rem);
    inset-block: 0;
    inset-inline-start: 0;
    pointer-events: none;
    position: absolute;
  }

  .st-entityCard--lineage .st-entityCard__accent {
    background: var(--st-component-diagramCard-accent, var(--st-semantic-action-primary));
  }
</style>
