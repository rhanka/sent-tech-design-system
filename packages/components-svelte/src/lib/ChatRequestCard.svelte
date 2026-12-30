<script lang="ts">
  import { tick, type Snippet } from "svelte";
  import type { HTMLAttributes } from "svelte/elements";
  import { ChevronDown } from "./lucide/index.js";

  type Props = Omit<HTMLAttributes<HTMLElement>, "class" | "title"> & {
    kind: "permission" | "question";
    class: string;
    title: string;
    titleId: string;
    icon: Snippet;
    subtitle?: Snippet;
    children: Snippet;
    compact?: boolean;
    centered?: boolean;
    resolved?: boolean;
    summary?: string;
    element?: HTMLDivElement;
    titleElement?: HTMLElement;
  };
  let {
    kind, class: className, title, titleId, icon, subtitle, children, compact = false, centered = false,
    resolved = false, summary, element = $bindable(), titleElement = $bindable(), ...rest
  }: Props = $props();
  const prefix = $derived(kind === "permission" ? "st-chatPermission" : "st-chatQuestion");

  // Keep keyboard focus on the answer when its form is replaced. Never move
  // focus on initial render or when a different card receives a response.
  $effect.pre(() => {
    if (!summary || !element || element.querySelector(":scope > details")) return;
    if (element.contains(element.ownerDocument.activeElement)) {
      void tick().then(() => element?.querySelector("summary")?.focus({ preventScroll: true }));
    }
  });
</script>

{#snippet body()}
  <div class="st-chatRequest__header {prefix}__header">
    <span class="st-chatRequest__icon {prefix}__icon" aria-hidden="true">{@render icon()}</span>
    <div class="st-chatRequest__heading {prefix}__heading">
      <p class="st-chatRequest__title {prefix}__title" id={titleId} tabindex="-1" bind:this={titleElement}>{title}</p>
      {@render subtitle?.()}
    </div>
  </div>
  {@render children()}
{/snippet}

<div {...rest} bind:this={element} class="st-chatRequest {className}" class:compact class:resolved class:centered
  data-kind={kind} role="group" aria-labelledby={titleId}>
  {#if summary}
    <details>
      <summary title={summary}>
        <span class="st-chatRequest__icon" aria-hidden="true">{@render icon()}</span>
        <span class="st-chatRequest__answer" role="status">{summary}</span>
        <ChevronDown size={15} aria-hidden="true" />
      </summary>
      <div class="st-chatRequest__details">{@render body()}</div>
    </details>
  {:else}
    {@render body()}
  {/if}
</div>

<style>
  .st-chatRequest, .st-chatRequest__details {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: var(--st-spacing-3, .75rem);
    min-width: 0;
  }
  .st-chatRequest {
    box-sizing: border-box;
    width: 100%;
    background: var(--st-component-chatPermission-background, var(--st-semantic-surface-default));
    color: var(--st-semantic-text-primary);
    border: 1px solid var(--st-component-chatPermission-border, var(--st-semantic-status-pending, var(--st-semantic-feedback-warning)));
    border-radius: var(--st-component-chatPermission-radius, var(--st-radius-md, .5rem));
    padding: var(--st-spacing-3, .75rem) var(--st-spacing-4, 1rem);
    font-size: .875rem;
  }
  .st-chatRequest[data-kind="question"] {
    gap: var(--st-spacing-2, .5rem);
    border-color: var(--st-semantic-border-interactive, var(--st-semantic-border-subtle));
  }
  .st-chatRequest[data-kind="question"]:not(.compact) {
    background: var(--st-semantic-surface-default);
    border-radius: var(--st-radius-md, .5rem);
    margin: 0;
  }
  .st-chatRequest[data-kind="question"]:not(.compact) .st-chatRequest__header { flex-wrap: wrap; }
  .st-chatRequest[data-kind="question"]:not(.compact) .st-chatRequest__title { font-weight: 600; }
  .st-chatRequest[data-kind="question"]:not(.compact) .st-chatRequest__heading { gap: var(--st-spacing-2, .5rem); }
  .st-chatRequest[data-kind="question"]:not(.compact) .st-chatRequest__icon { color: var(--st-semantic-text-secondary); padding: 0; }
  .st-chatRequest.resolved, .st-chatRequest[data-fallback] {
    border-color: var(--st-component-chatPermission-resolvedBorder, var(--st-semantic-border-subtle));
  }
  .st-chatRequest__header {
    display: flex;
    align-items: flex-start;
    gap: var(--st-spacing-2, .5rem);
  }
  .st-chatRequest.centered {
    text-align: center;
  }
  .centered .st-chatRequest__header {
    align-items: center;
    flex-direction: column;
  }
  .st-chatRequest__icon {
    display: inline-flex;
    flex: none;
    padding-top: .125rem;
    color: var(--st-semantic-status-pending, var(--st-semantic-feedback-warning));
  }
  .resolved .st-chatRequest__icon { color: var(--st-semantic-text-secondary); }
  .st-chatRequest__heading { display: grid; gap: .125rem; min-width: 0; }
  .st-chatRequest__title { font-weight: 650; margin: 0; }
  .st-chatRequest__title:focus-visible, summary:focus-visible {
    outline: var(--st-focus-width, 2px) solid var(--st-focus-color, var(--st-semantic-border-interactive));
    outline-offset: var(--st-focus-offset, 2px);
  }
  .st-chatRequest.compact {
    container: chat-request / inline-size;
    --st-component-button-anatomy-density-sm-fontSize: .6875rem;
    --st-component-button-anatomy-density-sm-paddingBlock: .25rem;
    --st-component-button-anatomy-density-sm-paddingInline: .5rem;
    --st-component-button-anatomy-density-sm-paddingInlineEnd: .5rem;
    --st-component-button-anatomy-density-sm-controlHeight: 1.5rem;
    --st-component-button-anatomy-typography-lineHeight: 1rem;
    --st-component-button-anatomy-shape-radius: .25rem;
    font-size: .6875rem;
    line-height: 1rem;
    padding: .5rem;
    gap: .5rem;
    border-color: var(--st-semantic-border-subtle);
    border-radius: .25rem;
  }
  .compact .st-chatRequest__title { font-size: .75rem; font-weight: 600; }
  .st-chatRequest__details { margin-top: .5rem; gap: .5rem; }
  .st-chatRequest__details .st-chatRequest__icon { display: none; }
  summary {
    display: flex;
    align-items: center;
    gap: .5rem;
    cursor: pointer;
    list-style: none;
    font-weight: 600;
  }
  summary::-webkit-details-marker { display: none; }
  summary .st-chatRequest__icon { padding: 0; }
  .st-chatRequest__answer { flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  details[open] > summary > :global(svg) { transform: rotate(180deg); }
</style>
