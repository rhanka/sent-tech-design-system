<script lang="ts" module>
  import type { Snippet } from "svelte";
  import type { HoverResult } from "@sentropic/diagram-canvas";

  export type HoverCardPlacement = "top" | "bottom" | "start" | "end";

  export type HoverCardLabels = {
    /** Painted after the excerpt when the payload was trimmed. Default `…`. */
    truncatedMark: string;
    /** Visually hidden companion of the mark, so SR users get the same signal. */
    truncatedHint: string;
  };

  export const DEFAULT_HOVER_CARD_LABELS: HoverCardLabels = {
    truncatedMark: "…",
    truncatedHint: "(truncated)"
  };

  export interface HoverCardProps {
    /**
     * DS-1: the ONLY content prop. No ids, no fetch, no rich-HTML slot — a
     * payload is display text and nothing else.
     */
    payload: HoverResult;
    /** Preferred side; flipped when that side has no room. Default `top`. */
    placement?: HoverCardPlacement;
    labels?: Partial<HoverCardLabels>;
    /** The occurrence element (trigger). The host keeps it focusable. */
    children: Snippet;
    class?: string;
  }
</script>

<script lang="ts">
  import { tick, untrack } from "svelte";
  import { validateHoverPayload } from "@sentropic/diagram-canvas";

  let {
    payload: input,
    placement = "top",
    labels,
    children,
    class: className
  }: HoverCardProps = $props();

  // A custom hoverFor and a directly supplied prop bypass the document adapter.
  const payload = $derived(validateHoverPayload(input) ? input : undefined);
  const t = $derived({ ...DEFAULT_HOVER_CARD_LABELS, ...labels });
  const tooltipId = $props.id();

  /** 8 px of breathing room the card keeps inside the viewport. */
  const VIEWPORT_MARGIN = 8;
  /** Brief grace for pointer jitter outside the trigger, bridge and tooltip. */
  const HOVER_HIDE_DELAY_MS = 150;
  /** What can receive `aria-describedby`: a real focusable, never a wrapper. */
  const FOCUSABLE = "button, a[href], input, select, textarea, [tabindex]:not([tabindex='-1'])";

  let triggerEl = $state<HTMLElement | null>(null);
  let cardEl = $state<HTMLElement | null>(null);
  let open = $state(false);
  /** Esc dismisses while hovered; the next hover or focus re-arms it. */
  let dismissed = $state(false);
  let resolvedPlacement = $state<HoverCardPlacement>(untrack(() => placement));
  let position = $state<{ readonly top: number; readonly left: number; readonly bridge: string } | undefined>(undefined);
  let pointerInside = $state(false);
  let focusInside = $state(false);
  /** The occurrence element the card currently describes (the focused one). */
  let described = $state<HTMLElement | null>(null);
  let hideTimer: ReturnType<typeof setTimeout> | undefined;

  const show = () => {
    if (!payload || dismissed || open) return;
    resolvedPlacement = placement;
    open = true;
  };

  // A host may resolve the payload *after* the pointer is already on the
  // occurrence (lazy lookup): open as soon as it becomes described.
  $effect(() => {
    if (!payload) {
      open = false;
      position = undefined;
      return;
    }
    if (open || dismissed) return;
    if (!pointerInside && !focusInside) return;
    show();
  });

  // Esc dismisses while hovered (WCAG 1.4.13). Capture phase on `window`, so a
  // surrounding shell does not also act on the same key: dismissing the card is
  // the narrower intent and wins.
  $effect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.stopPropagation();
      open = false;
      dismissed = true;
    };
    window.addEventListener("keydown", onKey, { capture: true });
    return () => window.removeEventListener("keydown", onKey, { capture: true });
  });

  const cancelHide = () => {
    if (hideTimer === undefined) return;
    clearTimeout(hideTimer);
    hideTimer = undefined;
  };

  const hide = () => {
    cancelHide();
    pointerInside = false;
    focusInside = false;
    open = false;
    dismissed = false;
    described = null;
    position = undefined;
  };

  /**
   * Leaving the surface is not final: the pointer can still be on its way to
   * the card (WCAG 1.4.13), and coming back must cancel the pending close.
   */
  const scheduleHide = () => {
    cancelHide();
    hideTimer = setTimeout(() => {
      hideTimer = undefined;
      hide();
    }, HOVER_HIDE_DELAY_MS);
  };

  $effect(() => () => cancelHide());

  /**
   * DS-2: the description is linked from the occurrence element itself, not
   * from a wrapper — assistive tech announces the `aria-describedby` of the
   * FOCUSED element, so a card wrapping several occurrences must describe the
   * one the user is on. The trigger is a snippet (the DOM stays the host's), so
   * the attribute is merged while the card is open and put back byte-for-byte
   * when it closes: a host hint (`aria-describedby="hint-id"`) survives.
   */
  const closestFocusable = (node: EventTarget | null): HTMLElement | null =>
    node instanceof Element ? node.closest<HTMLElement>(FOCUSABLE) : null;

  /** The box the card is positioned against. */
  const anchor = (): HTMLElement | null =>
    described ?? triggerEl?.querySelector<HTMLElement>(FOCUSABLE) ?? triggerEl;

  $effect(() => {
    const target = described;
    if (target === null || !open || !payload) return;
    const previous = target.getAttribute("aria-describedby");
    const ids = previous === null ? [] : previous.split(/\s+/u).filter(Boolean);
    if (!ids.includes(tooltipId)) {
      target.setAttribute("aria-describedby", [...ids, tooltipId].join(" "));
    }
    return () => {
      if (previous === null) target.removeAttribute("aria-describedby");
      else target.setAttribute("aria-describedby", previous);
    };
  });

  /**
   * Measure-on-show positioning: keep the card 8 px inside the viewport, and
   * flip to the opposite side when the preferred side has no room. A host
   * without layout (SSR, jsdom) gets `position === undefined` and falls back to
   * the CSS-side placement, so nothing is measured into a corner.
   */
  $effect(() => {
    if (!open || !payload) return;
    const trigger = anchor();
    void tick().then(() => {
      if (trigger === null || cardEl === null) return;
      const anchor = trigger.getBoundingClientRect();
      const card = cardEl.getBoundingClientRect();
      if (anchor.width === 0 && anchor.height === 0) return;
      if (card.width === 0 && card.height === 0) return;
      const viewportWidth = window.innerWidth;
      const viewportHeight = window.innerHeight;
      let side = placement;
      const roomAbove = anchor.top >= card.height + VIEWPORT_MARGIN;
      const roomBelow = viewportHeight - anchor.bottom >= card.height + VIEWPORT_MARGIN;
      if (side === "top" && !roomAbove && roomBelow) side = "bottom";
      else if (side === "bottom" && !roomBelow && roomAbove) side = "top";
      else if (side === "start" && anchor.left < card.width + VIEWPORT_MARGIN) side = "end";
      else if (side === "end" && viewportWidth - anchor.right < card.width + VIEWPORT_MARGIN) side = "start";
      resolvedPlacement = side;
      const centredLeft = anchor.left + anchor.width / 2 - card.width / 2;
      const centredTop = anchor.top + anchor.height / 2 - card.height / 2;
      const rawLeft = side === "start" ? anchor.left - card.width - VIEWPORT_MARGIN : side === "end" ? anchor.right + VIEWPORT_MARGIN : centredLeft;
      const rawTop = side === "top" ? anchor.top - card.height - VIEWPORT_MARGIN : side === "bottom" ? anchor.bottom + VIEWPORT_MARGIN : centredTop;
      const top = Math.max(VIEWPORT_MARGIN, Math.min(rawTop, viewportHeight - card.height - VIEWPORT_MARGIN));
      const left = Math.max(VIEWPORT_MARGIN, Math.min(rawLeft, viewportWidth - card.width - VIEWPORT_MARGIN));

      // A transparent sibling fills the gap without increasing the tooltip's
      // scroll dimensions. It shares the trigger's pointer handlers, so even
      // a pointer paused here indefinitely stays inside the hover surface.
      const horizontal = side === "start" || side === "end";
      const bridgeTop = side === "top" ? top + card.height : side === "bottom" ? anchor.bottom : top;
      const bridgeLeft = side === "start" ? left + card.width : side === "end" ? anchor.right : left;
      const bridge = `top: ${bridgeTop}px; left: ${bridgeLeft}px; width: ${horizontal ? VIEWPORT_MARGIN : card.width}px; height: ${horizontal ? card.height : VIEWPORT_MARGIN}px;`;
      position = { top, left, bridge };
    });
  });

  const positionStyle = $derived(
    position === undefined ? undefined : `top: ${position.top}px; left: ${position.left}px;`
  );

  const classes = $derived(
    ["st-hoverCard", `st-hoverCard--${resolvedPlacement}`, position !== undefined && "st-hoverCard--placed", className]
      .filter(Boolean)
      .join(" ")
  );
</script>

<div
  class="st-hoverCard__trigger"
  role="presentation"
  bind:this={triggerEl}
  onpointerover={(event) => {
    // A tap selects; it never opens the card (DS-2).
    if (event.pointerType === "touch") return;
    pointerInside = true;
    cancelHide();
    const target = closestFocusable(event.target);
    if (target !== null) described = target;
    show();
  }}
  onpointerout={(event) => {
    const next = event.relatedTarget;
    if (next instanceof Node && triggerEl?.contains(next)) return;
    pointerInside = false;
    // Not `hide()`: the pointer may be on its way to the card (WCAG 1.4.13).
    scheduleHide();
  }}
  onfocusin={(event) => {
    focusInside = true;
    const target = closestFocusable(event.target);
    if (target !== null) described = target;
    show();
  }}
  onfocusout={(event) => {
    const next = event.relatedTarget;
    if (next instanceof Node && triggerEl?.contains(next)) return;
    focusInside = false;
    // The description follows the FOCUSED occurrence: nothing here is being
    // described any more, even when the pointer keeps the card on screen.
    described = null;
    if (!pointerInside) hide();
  }}
>
  {@render children()}
  {#if payload && open}
    {#if position}
      <div aria-hidden="true" class="st-hoverCard__bridge" style={position.bridge}></div>
    {/if}
    <div
      class={classes}
      bind:this={cardEl}
      role="tooltip"
      id={tooltipId}
      data-hoverCard-placement={resolvedPlacement}
      data-hoverCard-truncated={payload.truncated ? "true" : undefined}
      style={positionStyle}
    >
      <p class="st-hoverCard__title" data-hoverCard-title="">
        {payload.title}{#if payload.truncated && payload.excerpt === undefined}<span aria-hidden="true">{t.truncatedMark}</span><span class="st-hoverCard__srOnly">{t.truncatedHint}</span>{/if}
      </p>
      {#if payload.excerpt !== undefined}
        <p class="st-hoverCard__excerpt" data-hoverCard-excerpt="">
          {payload.excerpt}{#if payload.truncated}<span aria-hidden="true">{t.truncatedMark}</span><span class="st-hoverCard__srOnly">{t.truncatedHint}</span>{/if}
        </p>
      {/if}
      {#if payload.properties.length > 0}
        <dl class="st-hoverCard__properties" data-hoverCard-properties="">
          {#each payload.properties as property, index (index)}
            <div class="st-hoverCard__property">
              <dt>{property.label}</dt>
              <dd>{property.value}</dd>
            </div>
          {/each}
        </dl>
      {/if}
      {#if payload.provenance !== undefined}
        <footer class="st-hoverCard__footer" data-hoverCard-footer="">
          <span class="st-hoverCard__provenance" data-hoverCard-provenance="">{payload.provenance}</span>
        </footer>
      {/if}
    </div>
  {/if}
</div>

<style>
  /* No box of its own: the trigger's own geometry is the anchor, so wrapping a
     card, a button or a table cell never changes the host's layout. */
  .st-hoverCard__trigger {
    display: contents;
  }

  .st-hoverCard {
    /* A tenant can supply a quieter inverse foreground for labels. */
    --hover-text: var(--st-component-tooltip-text, var(--st-semantic-text-inverse));
    --hover-secondary: var(--st-semantic-text-inverseSecondary, var(--hover-text));
    background: var(--st-component-tooltip-background, var(--st-semantic-surface-inverse));
    border: 1px solid var(--st-semantic-border-subtle);
    border-radius: var(--st-component-tooltip-radius, 0.375rem);
    box-shadow: var(--st-component-tooltip-shadow, 0 8px 24px rgb(15 23 42 / 18%));
    display: flex;
    flex-direction: column;
    gap: var(--st-spacing-2, 0.5rem);
    box-sizing: border-box;
    inline-size: max-content;
    max-inline-size: min(var(--st-component-hoverCard-maxWidth, 22rem), 100vw - 16px);
    padding: var(--st-spacing-3, 0.75rem);
    /* Opacity only: the card never moves, so the pointer cannot fall off it. */
    animation: st-hoverCard-fade var(--st-motion-fast, 120ms) var(--st-motion-easing, ease);
    position: absolute;
    z-index: var(--st-component-tooltip-zIndex, 60);
  }

  /* CSS-side placement, used before anything is measured (SSR, no layout). */
  .st-hoverCard--top {
    inset-block-end: 100%;
    inset-inline-start: 0;
  }

  .st-hoverCard--bottom {
    inset-block-start: 100%;
    inset-inline-start: 0;
  }

  .st-hoverCard--start {
    inset-inline-end: 100%;
  }

  .st-hoverCard--end {
    inset-inline-start: 100%;
  }

  /* Drop both logical edges from the provisional placement before applying
     the measured top/left. Otherwise top and start squeeze the fixed box. */
  .st-hoverCard--placed {
    inset: auto;
    position: fixed;
  }

  .st-hoverCard__bridge {
    position: fixed;
    z-index: var(--st-component-tooltip-zIndex, 60);
  }

  /* Host prose rules target the text directly, overriding inherited styles. */
  .st-hoverCard,
  .st-hoverCard__title,
  .st-hoverCard__title span,
  .st-hoverCard__excerpt,
  .st-hoverCard__excerpt span,
  .st-hoverCard__property dd {
    color: var(--hover-text);
    font-size: 0.8125rem;
  }

  .st-hoverCard__title {
    font-weight: 600;
    line-height: 1.3;
    margin: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .st-hoverCard__excerpt {
    line-height: 1.45;
    margin: 0;
    overflow-wrap: anywhere;
  }

  .st-hoverCard__properties {
    display: grid;
    gap: 2px;
    margin: 0;
  }

  .st-hoverCard__property {
    display: grid;
    gap: var(--st-spacing-2, 0.5rem);
    grid-template-columns: minmax(4rem, 35%) 1fr;
  }

  .st-hoverCard__property dt {
    /* Secondary text ON THE INVERSE SURFACE: aliasing the canvas secondary here
       is what painted DS-3's labels ~2.4:1 (P1-3). */
    color: var(--st-component-hoverCard-secondaryText, var(--hover-secondary));
    font-size: 0.8125rem;
  }

  .st-hoverCard__property dd {
    margin: 0;
    overflow-wrap: anywhere;
  }

  .st-hoverCard__footer {
    border-block-start: 1px solid var(--st-semantic-border-subtle);
    padding-block-start: var(--st-spacing-2, 0.5rem);
  }

  .st-hoverCard__provenance {
    color: var(--st-component-hoverCard-provenanceText, var(--hover-secondary));
    font-size: 0.75rem;
  }

  .st-hoverCard__srOnly {
    block-size: 1px;
    clip-path: inset(50%);
    inline-size: 1px;
    overflow: hidden;
    position: absolute;
    white-space: nowrap;
  }

  @keyframes st-hoverCard-fade {
    from {
      opacity: 0;
    }

    to {
      opacity: 1;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .st-hoverCard {
      animation: none;
    }
  }
</style>
