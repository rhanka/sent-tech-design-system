<script module lang="ts">
  import type {
    SwimlaneTimelineProps, TimelineEntry, TimelineLane, TimelineLocale, TimelineMarkStatus, TimelineMoment
  } from "./timelineStatus.js";

  export type { SwimlaneTimelineProps };
  export type SwimlaneTimelineStatus = TimelineMarkStatus;
  export type SwimlaneTimelineMoment = TimelineMoment;
  export type SwimlaneTimelineLane = TimelineLane;
  export type SwimlaneTimelineEntry = TimelineEntry;
  export type SwimlaneTimelineLocale = TimelineLocale;
  export type SwimlaneTimelineVariant = NonNullable<SwimlaneTimelineProps["variant"]>;
</script>

<script lang="ts">
  import Badge from "./Badge.svelte";
  import {
    buildSwimlaneTimelineModel, scrollTimeline, swimlaneTimelineCellColumn,
    type SwimlaneTimelineCard
  } from "./timelineStatus.js";

  let {
    moments, lanes, entries, locale, variant, label, caption, showGaps, class: className
  }: SwimlaneTimelineProps = $props();

  const model = $derived(buildSwimlaneTimelineModel({
    moments, lanes, entries, locale, variant, label, caption, showGaps
  }));
</script>

{#snippet cardContent(card: SwimlaneTimelineCard)}
  <span class="st-swimlaneTimeline__cardMeta">
    <span class="st-swimlaneTimeline__number">{card.moment.number}</span>
    <time class="st-swimlaneTimeline__date" datetime={card.moment.date}>{card.date}</time>
  </span>
  {#if card.thumbnail}
    <img class="st-swimlaneTimeline__thumb st-swimlaneTimeline__thumb--card"
      src={card.thumbnail} alt={card.thumbnailAlt ?? ""} loading="lazy" decoding="async" />
  {/if}
  <span class="st-swimlaneTimeline__status">
    <span aria-hidden="true">{card.mark}</span> <span>{card.statusLabel}</span>
  </span>
  <span class="st-swimlaneTimeline__label">{card.label}</span>
{/snippet}

<figure class={["st-swimlaneTimeline", `st-swimlaneTimeline--${model.variant}`, className]}
  aria-label={model.label}>
  {#if caption}<figcaption class="st-swimlaneTimeline__caption">{caption}</figcaption>{/if}
  <!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
  <div class="st-swimlaneTimeline__scroll" tabindex={model.variant === "timeline" ? 0 : undefined}
    role="region" aria-label={model.locale === "fr" ? "Défilement des couloirs" : "Scroll lanes"}
    onkeydown={(event) => scrollTimeline(event, model.columns)}>
    <div class="st-swimlaneTimeline__track" style:--st-timeline-columns={Math.max(1, model.columns)}>
      {#if model.variant === "timeline" && model.ticks.length}
        <div class="st-swimlaneTimeline__axis">
          <div class="st-swimlaneTimeline__ticks">
            {#each model.ticks as tick (tick.moment.id)}
              <a class="st-swimlaneTimeline__tick" href={tick.href} title={tick.moment.label}>
                <span class="st-swimlaneTimeline__tickNumber">{tick.moment.number}</span>
                <time datetime={tick.moment.date}>{tick.date}</time>
              </a>
            {/each}
          </div>
        </div>
      {/if}
      {#each model.lanes as laneModel (laneModel.lane.id)}
        {@const lane = laneModel.lane}
        <section class="st-swimlaneTimeline__lane" aria-label={lane.name} data-lane={lane.id}>
          <header class="st-swimlaneTimeline__head">
            <div class="st-swimlaneTimeline__headBody">
              {#if lane.thumbnail}
                <img class="st-swimlaneTimeline__thumb" src={lane.thumbnail}
                  alt={lane.thumbnailAlt ?? ""} loading="lazy" decoding="async" />
              {/if}
              <div>
                <span class="st-swimlaneTimeline__name">
                  {#if laneModel.href}
                    <a class="st-swimlaneTimeline__headLink" href={laneModel.href}>{lane.name}</a>
                  {:else}
                    {lane.name}
                  {/if}
                </span>
                {#if lane.badge}
                  <Badge tone={lane.badge.tone} size="sm" class="st-swimlaneTimeline__badge">{lane.badge.label}</Badge>
                {/if}
              </div>
            </div>
            {#if lane.validated}<p class="st-swimlaneTimeline__validated">{lane.validated}</p>{/if}
          </header>
          <div class="st-swimlaneTimeline__cards">
            {#each laneModel.gaps as gap (gap.after)}
              <span class="st-swimlaneTimeline__gap"
                style:--st-timeline-column={`${swimlaneTimelineCellColumn(gap.after + 1)} / span ${gap.columns}`}
                role="img" aria-label={gap.title} title={gap.title}></span>
            {/each}
            {#each laneModel.cards as card (card.moment.id)}
              <div class="st-swimlaneTimeline__cell" data-moment={card.moment.id}
                style:--st-timeline-column={model.variant === "timeline" ? swimlaneTimelineCellColumn(card.column) : undefined}>
                {#if card.href}
                  <a class="st-swimlaneTimeline__card" href={card.href} title={card.title} data-status={card.status}>
                    {@render cardContent(card)}
                  </a>
                {:else}
                  <div class="st-swimlaneTimeline__card" role="group"
                    aria-label={`${card.title} — ${card.statusLabel}`} title={card.title} data-status={card.status}>
                    {@render cardContent(card)}
                  </div>
                {/if}
              </div>
            {/each}
          </div>
        </section>
      {/each}
    </div>
  </div>
</figure>

<style>
  .st-swimlaneTimeline {
    --st-timeline-lane-width: calc(var(--st-spacing-16) * 3);
    --st-timeline-moment-width: calc(var(--st-spacing-16) + var(--st-spacing-16));
    container-type: inline-size;
    margin: 0;
    inline-size: 100%;
    min-inline-size: 0;
    color: var(--st-semantic-text-primary);
    font: var(--st-typography-label-size) / var(--st-typography-label-lineHeight) var(--st-font-sans);
  }

  .st-swimlaneTimeline__caption {
    margin-block-end: var(--st-spacing-2);
    font-weight: var(--st-typography-label-weight);
  }

  .st-swimlaneTimeline__scroll {
    overflow-x: auto;
    border: var(--st-border-width-thin, 1px) solid var(--st-semantic-border-subtle);
    border-radius: var(--st-radius-none);
    scroll-padding-inline-start: var(--st-timeline-lane-width);
  }

  .st-swimlaneTimeline__track {
    min-inline-size: calc(var(--st-timeline-lane-width) + var(--st-timeline-columns) * var(--st-timeline-moment-width));
  }

  .st-swimlaneTimeline__axis,
  .st-swimlaneTimeline__lane {
    display: grid;
    grid-template-columns: var(--st-timeline-lane-width) minmax(0, 1fr);
    border-block-end: var(--st-border-width-thin, 1px) solid var(--st-semantic-border-subtle);
  }

  .st-swimlaneTimeline__axis,
  .st-swimlaneTimeline__lane:nth-of-type(even) {
    background: var(--st-semantic-surface-subtle);
  }

  .st-swimlaneTimeline__lane:last-child {
    border-block-end: 0;
  }

  .st-swimlaneTimeline__ticks,
  .st-swimlaneTimeline__cards {
    display: grid;
    grid-template-columns: repeat(var(--st-timeline-columns), minmax(0, 1fr));
    padding: var(--st-spacing-1);
    gap: var(--st-spacing-1);
  }

  .st-swimlaneTimeline__ticks {
    grid-column: 2;
  }

  .st-swimlaneTimeline__tick,
  .st-swimlaneTimeline__headLink {
    color: inherit;
  }

  .st-swimlaneTimeline__tick {
    display: flex;
    align-items: center;
    gap: var(--st-spacing-1);
    padding: var(--st-spacing-1);
    text-decoration: none;
  }

  .st-swimlaneTimeline__head {
    position: sticky;
    inset-inline-start: 0;
    z-index: 1;
    padding: var(--st-spacing-2);
    background: var(--st-semantic-surface-default);
    border-inline-end: var(--st-border-width-thin, 1px) solid var(--st-semantic-border-subtle);
  }

  .st-swimlaneTimeline__headBody {
    display: flex;
    align-items: flex-start;
    gap: var(--st-spacing-2);
    overflow-wrap: anywhere;
  }

  .st-swimlaneTimeline__name {
    display: block;
    font-weight: var(--st-typography-label-weight);
  }

  .st-swimlaneTimeline__head :global(.st-swimlaneTimeline__badge) {
    color: var(--st-semantic-text-primary);
    background: color-mix(in srgb, var(--st-timeline-status, var(--st-semantic-border-strong)) 16%, var(--st-semantic-surface-default));
  }

  .st-swimlaneTimeline__head :global(.st-swimlaneTimeline__badge.st-badge--success) {
    --st-timeline-status: var(--st-semantic-feedback-success);
  }

  .st-swimlaneTimeline__head :global(.st-swimlaneTimeline__badge.st-badge--warning) {
    --st-timeline-status: var(--st-semantic-feedback-warning);
  }

  .st-swimlaneTimeline__head :global(.st-swimlaneTimeline__badge.st-badge--error) {
    --st-timeline-status: var(--st-semantic-feedback-error);
  }

  .st-swimlaneTimeline__head :global(.st-swimlaneTimeline__badge.st-badge--info) {
    --st-timeline-status: var(--st-semantic-feedback-info);
  }

  .st-swimlaneTimeline__validated {
    margin: var(--st-spacing-2) 0 0;
    color: var(--st-semantic-text-secondary);
    overflow-wrap: anywhere;
  }

  .st-swimlaneTimeline__thumb {
    display: block;
    aspect-ratio: 16 / 9;
    background: var(--st-semantic-surface-subtle);
    object-fit: cover;
    inline-size: var(--st-spacing-12);
    flex: none;
  }

  .st-swimlaneTimeline__thumb--card {
    inline-size: 100%;
  }

  .st-swimlaneTimeline__cell,
  .st-swimlaneTimeline__gap {
    grid-row: 1;
    grid-column: var(--st-timeline-column);
    min-inline-size: 0;
  }

  .st-swimlaneTimeline__gap {
    align-self: center;
    border-block-start: var(--st-border-width-thin, 1px) dashed var(--st-semantic-border-strong);
  }

  .st-swimlaneTimeline__card {
    --st-timeline-status: var(--st-semantic-border-strong);
    display: flex;
    flex-direction: column;
    gap: var(--st-spacing-1);
    box-sizing: border-box;
    height: 100%;
    padding: var(--st-spacing-1);
    color: inherit;
    text-decoration: none;
    background: var(--st-semantic-surface-default);
    border: var(--st-border-width-thin, 1px) solid var(--st-semantic-border-subtle);
    border-inline-start: var(--st-focus-width) solid var(--st-timeline-status);
    border-radius: var(--st-radius-none);
  }

  .st-swimlaneTimeline__card[data-status="validated"] { --st-timeline-status: var(--st-semantic-feedback-success); }
  .st-swimlaneTimeline__card[data-status="rejected"] { --st-timeline-status: var(--st-semantic-feedback-error); }
  .st-swimlaneTimeline__card[data-status="rule"] { --st-timeline-status: var(--st-semantic-feedback-info); }
  .st-swimlaneTimeline__card[data-status="partial"] { --st-timeline-status: var(--st-semantic-feedback-warning); }

  .st-swimlaneTimeline__cardMeta {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: var(--st-spacing-1);
  }

  .st-swimlaneTimeline__number,
  .st-swimlaneTimeline__tickNumber {
    display: inline-grid;
    place-items: center;
    box-sizing: border-box;
    min-inline-size: var(--st-spacing-6);
    min-block-size: var(--st-spacing-6);
    padding-inline: var(--st-spacing-1);
    border-radius: var(--st-radius-pill);
    background: color-mix(in srgb, var(--st-timeline-status, var(--st-semantic-feedback-info)) 70%, var(--st-semantic-text-primary));
    color: var(--st-semantic-surface-default);
    font-weight: var(--st-typography-label-weight);
    flex: none;
  }

  .st-swimlaneTimeline__status {
    color: color-mix(in srgb, var(--st-timeline-status) 65%, var(--st-semantic-text-primary));
    font-weight: var(--st-typography-label-weight);
  }

  .st-swimlaneTimeline__label {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .st-swimlaneTimeline__tick:hover,
  a.st-swimlaneTimeline__card:hover .st-swimlaneTimeline__label {
    text-decoration: underline;
  }

  .st-swimlaneTimeline__scroll:focus-visible,
  .st-swimlaneTimeline a:focus-visible {
    outline: var(--st-focus-width) solid var(--st-focus-color);
    outline-offset: calc(-1 * var(--st-focus-offset));
  }

  .st-swimlaneTimeline--stacked .st-swimlaneTimeline__track {
    min-inline-size: 0;
  }

  .st-swimlaneTimeline--stacked .st-swimlaneTimeline__lane {
    display: block;
  }

  .st-swimlaneTimeline--stacked .st-swimlaneTimeline__head {
    position: static;
    border-inline-end: 0;
  }

  .st-swimlaneTimeline--stacked .st-swimlaneTimeline__cards {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: var(--st-spacing-2);
    padding: var(--st-spacing-2);
  }

  .st-swimlaneTimeline--stacked .st-swimlaneTimeline__cell {
    grid-area: auto;
  }

  @container (max-width: 47.99rem) {
    .st-swimlaneTimeline__axis,
    .st-swimlaneTimeline__gap {
      display: none;
    }

    .st-swimlaneTimeline__track {
      min-inline-size: 0;
    }

    .st-swimlaneTimeline__lane {
      display: block;
    }

    .st-swimlaneTimeline__head {
      position: static;
      border-inline-end: 0;
    }

    .st-swimlaneTimeline__cards {
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: var(--st-spacing-2);
      padding: var(--st-spacing-2);
    }

    .st-swimlaneTimeline__cell {
      grid-area: auto;
    }
  }
</style>
