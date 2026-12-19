<script lang="ts">
  import type { Snippet } from "svelte";
  import type { HTMLAttributes } from "svelte/elements";
  import Tag from "./Tag.svelte";
  import CodeSnippet from "./CodeSnippet.svelte";
  import { ChevronRight, LoaderCircle, Wrench } from "./lucide/index.js";
  import {
    DEFAULT_TOOL_CALL_STATUS_LABELS,
    TOOL_CALL_STATUS_TONES,
    formatChatDuration,
    normalizeToolCallStatus,
    stringifyChatPayload,
    type ChatToolCallStatus,
    type ChatToolCallStatusInput
  } from "./chat-code.js";

  type ChatToolCallProps = Omit<HTMLAttributes<HTMLElement>, "class" | "ontoggle"> & {
    toolName: string;
    status?: ChatToolCallStatusInput;
    toolCallId?: string;
    /** One-line description next to the tool name (command, file path…). */
    summary?: string;
    /** Number = milliseconds; string is rendered verbatim. */
    duration?: string | number;
    /** String or JSON-serializable value. */
    args?: unknown;
    result?: unknown;
    argsLanguage?: string;
    resultLanguage?: string;
    /** Open state. When left undefined it follows the status: collapsed once completed. */
    expanded?: boolean;
    /** The host omitted output. Local expansion cannot recover it. */
    truncated?: boolean;
    truncatedLabel?: string;
    statusLabels?: Partial<Record<ChatToolCallStatus, string>>;
    argsLabel?: string;
    resultLabel?: string;
    durationLabel?: string;
    copyLabel?: string;
    copiedLabel?: string;
    ontoggle?: (expanded: boolean) => void;
    /** Extra content under the result (custom renderers, links…). */
    children?: Snippet;
    class?: string;
  };

  let {
    toolName,
    status = "pending",
    toolCallId,
    summary,
    duration,
    args,
    result,
    argsLanguage = "json",
    resultLanguage,
    truncated = false,
    truncatedLabel = "Output truncated",
    expanded = $bindable(),
    statusLabels,
    argsLabel = "Arguments",
    resultLabel = "Result",
    durationLabel = "Duration",
    copyLabel = "Copy",
    copiedLabel = "Copied",
    ontoggle,
    children,
    class: className,
    ...rest
  }: ChatToolCallProps = $props();

  const uid = $props.id();
  const bodyId = `st-chatToolCall-${uid}-body`;

  const normalized = $derived(normalizeToolCallStatus(status));
  const isOpen = $derived(expanded ?? normalized !== "completed");
  const statusText = $derived(statusLabels?.[normalized] ?? DEFAULT_TOOL_CALL_STATUS_LABELS[normalized]);
  const durationText = $derived(formatChatDuration(duration));
  const argsText = $derived(stringifyChatPayload(args));
  const resultText = $derived(stringifyChatPayload(result));
  const resolvedResultLanguage = $derived(
    resultLanguage ?? (typeof result === "string" ? "text" : "json")
  );
  const hasBody = $derived(Boolean(argsText || resultText || children));

  const classes = () =>
    ["st-chatToolCall", `st-chatToolCall--${normalized}`, className].filter(Boolean).join(" ");

  function toggle() {
    const next = !isOpen;
    expanded = next;
    ontoggle?.(next);
  }
</script>

<section
  {...rest}
  class={classes()}
  data-status={normalized}
  data-tool-call-id={toolCallId}
  aria-busy={normalized === "running" ? "true" : undefined}
>
  <header class="st-chatToolCall__header">
    <button
      type="button"
      class="st-chatToolCall__toggle"
      aria-expanded={hasBody ? isOpen : undefined}
      aria-controls={hasBody ? bodyId : undefined}
      disabled={!hasBody}
      onclick={toggle}
    >
      {#if hasBody}
        <span class="st-chatToolCall__chevron" class:st-chatToolCall__chevron--open={isOpen} aria-hidden="true">
          <ChevronRight size={16} />
        </span>
      {/if}
      <span class="st-chatToolCall__icon" aria-hidden="true">
        {#if normalized === "running"}
          <span class="st-chatToolCall__spinner"><LoaderCircle size={16} /></span>
        {:else}
          <Wrench size={16} />
        {/if}
      </span>
      <span class="st-chatToolCall__name">{toolName}</span>
      {#if summary}<span class="st-chatToolCall__summary">{summary}</span>{/if}
    </button>
    <span class="st-chatToolCall__meta">
      {#if durationText}
        <span class="st-chatToolCall__duration">
          <span class="st-chatToolCall__srOnly">{durationLabel}: </span>{durationText}
        </span>
      {/if}
      <Tag size="sm" tone={TOOL_CALL_STATUS_TONES[normalized]} class="st-chatToolCall__status">{statusText}</Tag>
    </span>
  </header>
  {#if truncated}<p class="st-chatToolCall__notice">{truncatedLabel}</p>{/if}
  {#if hasBody}
    <div class="st-chatToolCall__body" id={bodyId} hidden={!isOpen}>
      {#if argsText}
        <div class="st-chatToolCall__section">
          <p class="st-chatToolCall__sectionLabel">{argsLabel}</p>
          <CodeSnippet code={argsText} language={argsLanguage} {copyLabel} {copiedLabel} />
        </div>
      {/if}
      {#if resultText}
        <div class="st-chatToolCall__section">
          <p class="st-chatToolCall__sectionLabel">{resultLabel}</p>
          <CodeSnippet code={resultText} language={resolvedResultLanguage} {copyLabel} {copiedLabel} />
        </div>
      {/if}
      {@render children?.()}
    </div>
  {/if}
</section>

<style>
  .st-chatToolCall {
    box-sizing: border-box;
    background: var(--st-component-chatToolCall-background, var(--st-component-chat-toolCallSurface, var(--st-semantic-surface-subtle)));
    border: 1px solid var(--st-component-chatToolCall-border, var(--st-semantic-border-subtle));
    border-radius: var(--st-component-chatToolCall-radius, var(--st-radius-md, 0.5rem));
    color: var(--st-semantic-text-primary);
    font-size: 0.875rem;
    min-width: 0;
    width: 100%;
  }

  .st-chatToolCall--failed {
    border-color: var(--st-component-chatToolCall-failedBorder, var(--st-semantic-status-failed, var(--st-semantic-feedback-error)));
  }

  .st-chatToolCall--running {
    border-color: var(--st-component-chatToolCall-runningBorder, var(--st-semantic-status-processing, var(--st-semantic-feedback-info)));
  }

  .st-chatToolCall__header {
    align-items: center;
    display: flex;
    gap: var(--st-spacing-2, 0.5rem);
    padding: var(--st-spacing-1, 0.25rem) var(--st-spacing-2, 0.5rem);
  }

  .st-chatToolCall__toggle {
    align-items: center;
    background: transparent;
    border: 0;
    border-radius: var(--st-radius-small, 0.375rem);
    color: inherit;
    cursor: pointer;
    display: flex;
    flex: 1 1 auto;
    font: inherit;
    gap: var(--st-spacing-2, 0.5rem);
    min-height: 2.25rem;
    min-width: 0;
    padding: var(--st-spacing-1, 0.25rem);
    text-align: start;
  }

  .st-chatToolCall__toggle:disabled {
    cursor: default;
  }

  .st-chatToolCall__toggle:hover:not(:disabled) {
    background: var(--st-component-control-hoverBackground, var(--st-semantic-surface-default));
  }

  .st-chatToolCall__toggle:focus-visible {
    outline: var(--st-focus-width, 2px) solid var(--st-focus-color, var(--st-semantic-border-interactive));
    outline-offset: var(--st-focus-offset, 2px);
  }

  .st-chatToolCall__chevron {
    color: var(--st-semantic-text-secondary);
    display: inline-flex;
    transition: transform 120ms ease;
  }

  .st-chatToolCall__chevron--open {
    transform: rotate(90deg);
  }

  .st-chatToolCall__icon {
    color: var(--st-semantic-text-secondary);
    display: inline-flex;
    flex: 0 0 auto;
  }

  .st-chatToolCall__spinner {
    animation: st-chatToolCall-spin 1s linear infinite;
    color: var(--st-semantic-status-processing, var(--st-semantic-feedback-info));
    display: inline-flex;
  }

  @keyframes st-chatToolCall-spin {
    to {
      transform: rotate(360deg);
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .st-chatToolCall__spinner {
      animation: none;
    }
    .st-chatToolCall__chevron {
      transition: none;
    }
  }

  .st-chatToolCall__name {
    flex-shrink: 0;
    max-width: 45%;
    overflow: hidden;
    text-overflow: ellipsis;
    font-family: var(--st-font-mono, monospace);
    font-weight: 600;
    white-space: nowrap;
  }

  .st-chatToolCall__summary {
    color: var(--st-semantic-text-secondary);
    font-family: var(--st-font-mono, monospace);
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .st-chatToolCall__meta {
    align-items: center;
    display: inline-flex;
    flex: 0 0 auto;
    gap: var(--st-spacing-2, 0.5rem);
  }

  .st-chatToolCall__duration {
    color: var(--st-semantic-text-secondary);
    font-size: 0.75rem;
    font-variant-numeric: tabular-nums;
  }

  .st-chatToolCall__srOnly {
    border: 0;
    clip: rect(0 0 0 0);
    height: 1px;
    margin: -1px;
    overflow: hidden;
    padding: 0;
    position: absolute;
    white-space: nowrap;
    width: 1px;
  }

  .st-chatToolCall__body {
    border-top: 1px solid var(--st-component-chatToolCall-border, var(--st-semantic-border-subtle));
    display: grid;
    gap: var(--st-spacing-3, 0.75rem);
    padding: var(--st-spacing-3, 0.75rem);
  }

  .st-chatToolCall__body[hidden] {
    display: none;
  }

  .st-chatToolCall__section {
    grid-template-columns: minmax(0, 1fr);
    display: grid;
    gap: var(--st-spacing-1, 0.25rem);
    min-width: 0;
  }

  .st-chatToolCall__notice {
    color: var(--st-semantic-text-secondary);
    font-size: 0.8125rem;
    margin: 0;
    padding: var(--st-spacing-2, 0.5rem);
  }

  .st-chatToolCall__sectionLabel {
    color: var(--st-semantic-text-secondary);
    font-size: 0.75rem;
    font-weight: 600;
    letter-spacing: 0.02em;
    margin: 0;
    text-transform: uppercase;
  }
</style>
