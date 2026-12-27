<script lang="ts" module>
  import type { Snippet } from "svelte";

  export interface LevelMapChapter {
    number: number;
    title: string;
    summaryLabel: string;
  }

  export interface LevelMapLevel {
    id: string;
    number: number;
    status: "passed" | "open" | "locked";
    accessibleName: string;
    /** Required in star mode. Open and locked levels carry zero stars. */
    stars?: 0 | 1 | 2 | 3;
  }

  export interface LevelMapReward {
    id: string;
    earned: boolean;
    accessibleName: string;
    /** Noninteractive, decorative artwork. */
    artwork: Snippet;
  }

  export interface LevelMapLabels {
    navigation: string;
    previous: string;
    next: string;
    /** Supply alongside onBack. Keep the visible label within 15 characters. */
    back?: string;
  }

  export interface LevelMapProps {
    chapter: LevelMapChapter;
    chapterCount: number | null;
    scoring: "stars" | "tiered";
    levels: readonly LevelMapLevel[];
    currentLevelId: string | null;
    rewards: readonly LevelMapReward[];
    labels: LevelMapLabels;
    onLevelActivate: (id: string) => void;
    onChapterChange: (chapter: number) => void;
    onBack?: () => void;
    /** Override keyboard-opener detection when the host replaces or manages the opener. */
    autoFocus?: boolean;
  }
</script>

<script lang="ts">
  import { untrack } from "svelte";
  import Button from "./Button.svelte";
  import Grid from "./Grid.svelte";
  import Icon from "./Icon.svelte";
  import PaginationNav from "./PaginationNav.svelte";
  import Rating from "./Rating.svelte";
  import Tile from "./Tile.svelte";
  import { Check, Lock } from "./lucide/index.js";

  function revealFocus(map: HTMLElement, target: EventTarget | null) {
    if (!(target instanceof HTMLElement) || !target.matches(".st-levelMap__tile, h2")) return;
    const dock = map.querySelector(".st-levelMap__dock");
    if (!dock) return;
    // The dock can wrap as text grows. Use its actual height when bringing a tile into view.
    map.style.setProperty("--st-levelMap-dock-space", `${Math.ceil(dock.getBoundingClientRect().height) + 4}px`);
    target.scrollIntoView?.({ block: "nearest", inline: "nearest" });
  }

  function moveTileFocus(event: KeyboardEvent & { currentTarget: EventTarget }, index: number) {
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || event.defaultPrevented) return;
    const list = (event.currentTarget as HTMLElement).closest("ol");
    if (!list) return;
    const buttons = Array.from(list.querySelectorAll("button"));
    const style = getComputedStyle(list);
    const columns = Number(style.getPropertyValue("--st-levelMap-columns")) || 5;
    const rowStart = index - index % columns;
    const direction = style.direction === "rtl" ? -1 : 1;

    let next: HTMLButtonElement | undefined;
    switch (event.key) {
      case "Home":
        next = buttons.find((button) => !button.disabled);
        break;
      case "End":
        next = buttons.reverse().find((button) => !button.disabled);
        break;
      case "ArrowLeft":
      case "ArrowRight": {
        const step = event.key === "ArrowRight" ? direction : -direction;
        for (let target = index + step; target >= rowStart && target < rowStart + columns; target += step) {
          const button = buttons[target];
          if (button && !button.disabled) {
            next = button;
            break;
          }
        }
        break;
      }
      case "ArrowUp":
      case "ArrowDown": {
        const step = event.key === "ArrowDown" ? columns : -columns;
        for (let target = index + step; target >= 0 && target < buttons.length; target += step) {
          if (!buttons[target].disabled) {
            next = buttons[target];
            break;
          }
        }
        break;
      }
      default:
        return;
    }
    event.preventDefault();
    next?.focus();
  }

  let {
    chapter, chapterCount, scoring, levels, currentLevelId, rewards, labels,
    onLevelActivate, onChapterChange, onBack, autoFocus,
  }: LevelMapProps = $props();
  const id = $props.id();
  let section: HTMLElement;
  let heading: HTMLHeadingElement;
  let displayedChapter: number | undefined;
  let requestedChapter: number | undefined;
  const stars = $derived(scoring === "stars");
  const score = $derived(levels.reduce((total, level) => (
    level.status === "passed" ? total + (stars ? level.stars ?? 0 : 1) : total
  ), 0));
  const back = $derived(labels.back ? onBack : undefined);

  $effect(() => {
    const number = chapter.number;
    const previous = displayedChapter;
    displayedChapter = number;
    if (previous === undefined) {
      const current = section.querySelector<HTMLButtonElement>('button[aria-current="step"]');
      const opener = section.ownerDocument.activeElement;
      if (untrack(() => autoFocus) ?? opener?.matches(":focus-visible")) (current ?? heading).focus();
      current?.scrollIntoView?.({ block: "nearest", inline: "nearest" });
    } else if (previous !== number) {
      if (requestedChapter === number) heading.focus();
      requestedChapter = undefined;
    }
  });

  function requestChapter(target: number) {
    requestedChapter = target;
    onChapterChange(target);
  }

  function dismiss(event: KeyboardEvent) {
    if (event.key === "Escape" && !event.defaultPrevented && back) {
      event.preventDefault();
      event.stopPropagation();
      back();
    }
  }
</script>

<!-- svelte-ignore a11y_no_noninteractive_element_interactions (Escape from any focused map control) -->
<section class="st-levelMap" bind:this={section} aria-labelledby={`${id}-heading`} onkeydown={dismiss} onfocuscapture={(event) => revealFocus(event.currentTarget, event.target)}>
  <div class="st-levelMap__layout">
    <header class="st-levelMap__header">
      <h2 id={`${id}-heading`} bind:this={heading} tabindex="-1" aria-describedby={`${id}-summary`}>
        {chapter.title}
      </h2>
      <p id={`${id}-summary`} aria-hidden="true">{chapter.summaryLabel} {score} / {levels.length * (stars ? 3 : 1)}</p>
    </header>
    <div class="st-levelMap__board">
      <Grid as="ol" class="st-levelMap__levels" role="list">
        {#each levels as level, index (level.id)}
          {@const locked = level.status === "locked"}
          {@const current = !locked && level.id === currentLevelId}
          {@const showCheck = level.status === "passed" && (!stars || level.stars === 0)}
          <li value={level.number}>
            <Tile
              class="st-levelMap__tile"
              variant="clickable"
              disabled={locked}
              aria-current={current ? "step" : undefined}
              aria-label={level.accessibleName}
              onclick={locked ? undefined : () => onLevelActivate(level.id)}
              onkeydown={(event) => moveTileFocus(event, index)}
            >
              <span class="st-levelMap__number" aria-hidden="true">
                {level.number}
                {#if showCheck}<Icon glyph={Check} size={12} class="st-levelMap__check" />{/if}
              </span>
              {#if locked}<Icon glyph={Lock} size={14} />{/if}
              {#if stars && !locked}<Rating max={3} value={level.stars ?? 0} readonly compact aria-hidden="true" />{/if}
            </Tile>
          </li>
        {/each}
      </Grid>
      {#if levels.length >= 3 && rewards.length > 0}
        <ul class="st-levelMap__rewards" role="list">
          {#each rewards.slice(0, Math.floor(levels.length / 3)) as reward (reward.id)}
            <li>
              <span class="st-levelMap__reward" data-earned={reward.earned ? "true" : undefined} role="img" aria-label={reward.accessibleName}>
                <span class="st-levelMap__artwork" aria-hidden="true">{@render reward.artwork()}</span>
                {#if reward.earned}<Icon glyph={Check} class="st-levelMap__check" size={14} />{/if}
              </span>
            </li>
          {/each}
        </ul>
      {/if}
    </div>
    <div class="st-levelMap__dock">
      <PaginationNav
        mode="adjacent"
        page={chapter.number}
        pageCount={chapterCount ?? undefined}
        label={labels.navigation}
        previousLabel={labels.previous}
        nextLabel={labels.next}
        onPageChange={requestChapter}
      />
      {#if back}<Button variant="secondary" onclick={back}>{labels.back}</Button>{/if}
    </div>
  </div>
</section>

<style>
  .st-levelMap {
    --st-levelMap-gap: min(8px, var(--st-spacing-2, 8px));
    --st-levelMap-dock-space: calc(max(44px, 3rem) + 2 * var(--st-spacing-2, 8px) + env(safe-area-inset-bottom, 0px));
    background: var(--st-semantic-surface-default, Canvas);
    box-sizing: border-box;
    color: var(--st-semantic-text-primary, CanvasText);
    container: st-level-map / inline-size;
    font-family: var(--st-font-sans, system-ui);
    padding-top: max(var(--st-spacing-4, 16px), env(safe-area-inset-top, 0px));
    padding-left: max(16px, env(safe-area-inset-left, 0px));
    padding-right: max(16px, env(safe-area-inset-right, 0px));
  }

  .st-levelMap__layout {
    display: grid;
    gap: var(--st-spacing-3, 12px);
    margin-inline: auto;
    max-inline-size: 36rem;
    min-inline-size: 0;
  }

  .st-levelMap__header {
    min-inline-size: 0;
    overflow-wrap: anywhere;
  }

  .st-levelMap__header h2 {
    font-family: var(--st-font-display, inherit);
    font-size: 1.375rem;
    line-height: 1.15;
    margin: 0;
    scroll-margin-block-end: var(--st-levelMap-dock-space);
  }

  .st-levelMap__header p {
    color: var(--st-semantic-text-muted, GrayText);
    font-size: var(--st-typography-label-size, 0.875rem);
    line-height: 1.4;
    margin: var(--st-spacing-1, 4px) 0 0;
  }

  .st-levelMap__board {
    --st-levelMap-columns: 5;
    min-inline-size: 0;
  }

  .st-levelMap__board :global(.st-levelMap__levels),
  .st-levelMap__rewards {
    display: grid;
    gap: var(--st-levelMap-gap);
    grid-template-columns: repeat(var(--st-levelMap-columns), minmax(0, 1fr));
    list-style: none;
    margin: 0;
    padding: 0;
  }

  .st-levelMap__board :global(.st-levelMap__tile) {
    align-content: center;
    box-sizing: border-box;
    font-size: var(--st-typography-control-size, 0.9375rem);
    font-weight: 650;
    height: 100%;
    line-height: 1.15;
    min-block-size: 56px;
    overflow-wrap: anywhere;
    padding: var(--st-spacing-1, 4px) 2px;
    position: relative;
    scroll-margin-block: 4px var(--st-levelMap-dock-space);
    text-align: center;
  }

  .st-levelMap__board :global(.st-levelMap__tile .st-tile__content) {
    gap: min(3px, var(--st-spacing-1, 4px));
    justify-items: center;
    min-inline-size: 0;
  }

  .st-levelMap__number {
    max-inline-size: 100%;
  }

  .st-levelMap__number :global(.st-levelMap__check) {
    margin-inline-start: 2px;
    vertical-align: -1px;
  }

  .st-levelMap__board :global(.st-rating__star) {
    color: inherit;
  }

  .st-levelMap__board :global(.st-rating__star--full) {
    color: var(--st-semantic-feedback-warning, currentColor);
  }

  .st-levelMap__board :global(.st-levelMap__tile:disabled) {
    background: var(--st-semantic-surface-subtle, Canvas);
    color: var(--st-semantic-text-muted, GrayText);
    opacity: 1;
  }

  .st-levelMap__board :global(.st-levelMap__tile[aria-current="step"]) {
    background: var(--st-semantic-action-primary, Highlight);
    border-color: var(--st-semantic-action-primary, Highlight);
    color: var(--st-semantic-action-primaryText, HighlightText);
    padding-block-start: calc(var(--st-spacing-1, 4px) + 4px);
  }

  .st-levelMap__board :global(.st-levelMap__tile[aria-current="step"]::before) {
    background: currentColor;
    border-radius: 2px;
    content: "";
    inset-block-start: 3px;
    inset-inline: 0;
    inline-size: 12px;
    block-size: 3px;
    margin-inline: auto;
    position: absolute;
  }

  .st-levelMap__board :global(.st-levelMap__tile:focus-visible) {
    box-shadow: none;
    outline: 2px solid var(--st-component-control-focusRing, Highlight);
    outline-offset: 2px;
    z-index: 1;
  }

  .st-levelMap__rewards {
    margin-block-start: var(--st-levelMap-gap);
  }

  .st-levelMap__reward {
    align-items: center;
    background: var(--st-semantic-surface-subtle, Canvas);
    border: 1px dashed currentColor;
    border-radius: var(--st-component-card-radius, 0.5rem);
    box-sizing: border-box;
    color: var(--st-semantic-text-muted, GrayText);
    display: flex;
    gap: 2px;
    justify-content: center;
    min-block-size: 36px;
    padding: 2px;
  }

  .st-levelMap__artwork {
    display: grid;
    min-inline-size: 0;
    place-items: center;
  }

  .st-levelMap__artwork :global(:is(svg, img, canvas)) {
    max-block-size: 28px;
    max-inline-size: 100%;
    object-fit: contain;
  }

  .st-levelMap__reward[data-earned="true"] {
    background: var(--st-component-card-background, Canvas);
    border-color: var(--st-component-card-border, ButtonBorder);
    border-style: solid;
    color: var(--st-semantic-text-primary, CanvasText);
  }

  .st-levelMap__reward :global(.st-levelMap__check),
  .st-levelMap__number :global(.st-levelMap__check) {
    color: var(--st-semantic-feedback-success, currentColor);
  }

  .st-levelMap__board :global([aria-current="step"] .st-levelMap__check) {
    color: inherit;
  }

  .st-levelMap__dock {
    align-items: center;
    background: var(--st-semantic-surface-default, Canvas);
    display: flex;
    flex-wrap: wrap;
    gap: var(--st-levelMap-gap);
    inset-block-end: 0;
    justify-content: space-between;
    padding-block: var(--st-spacing-2, 8px) max(var(--st-spacing-2, 8px), env(safe-area-inset-bottom, 0px));
    position: sticky;
    z-index: 2;
  }

  .st-levelMap__dock :global(.st-button) {
    min-block-size: 44px;
    min-inline-size: 44px;
    block-size: auto;
    max-inline-size: 100%;
    overflow-wrap: anywhere;
    white-space: normal;
  }

  @container st-level-map (width < 252px) {
    .st-levelMap__board { --st-levelMap-columns: 4; }
  }

  @container st-level-map (width < 200px) {
    .st-levelMap__board { --st-levelMap-columns: 3; }
  }

  @container st-level-map (width < 148px) {
    .st-levelMap__board { --st-levelMap-columns: 2; }
  }

  @container st-level-map (width < 96px) {
    .st-levelMap__board { --st-levelMap-columns: 1; }
  }

  @media (orientation: landscape) and (max-height: 400px) {
    .st-levelMap {
      padding-top: max(var(--st-spacing-2, 8px), env(safe-area-inset-top, 0px));
    }

    .st-levelMap__layout {
      gap: var(--st-spacing-1, 4px);
    }

    .st-levelMap__board :global(.st-levelMap__tile) {
      min-block-size: 44px;
      padding-block-end: 2px;
    }

    .st-levelMap__reward {
      min-block-size: 30px;
    }

    @container st-level-map (width >= 470px) {
      .st-levelMap__layout {
        align-items: start;
        column-gap: var(--st-spacing-4, 16px);
        grid-template-columns: minmax(9rem, 1fr) minmax(252px, 2fr);
      }

      .st-levelMap__dock {
        grid-column: 1 / -1;
      }
    }
  }

  @media (forced-colors: active) {
    .st-levelMap__board :global(.st-levelMap__tile[aria-current="step"]) {
      forced-color-adjust: none;
      background: Highlight;
      border-color: Highlight;
      color: HighlightText;
    }

    .st-levelMap__board :global(.st-rating__star--full),
    .st-levelMap__reward :global(.st-levelMap__check),
    .st-levelMap__number :global(.st-levelMap__check) {
      color: inherit;
    }

    .st-levelMap__board :global(.st-levelMap__tile:focus-visible) {
      outline-color: CanvasText;
    }
  }
</style>
