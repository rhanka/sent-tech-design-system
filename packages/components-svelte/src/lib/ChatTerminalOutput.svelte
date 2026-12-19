<script lang="ts">
  import type { HTMLAttributes } from "svelte/elements";
  import CopyButton from "./CopyButton.svelte";
  import Tag from "./Tag.svelte";
  import { Terminal } from "./lucide/index.js";

  type ChatTerminalOutputProps = Omit<HTMLAttributes<HTMLElement>, "class"> & {
    output: string;
    command?: string;
    /** `undefined` = still running; `0` = success; anything else = failure. `null` = no status shown. */
    exitCode?: number | null;
    /** Prompt glyph before the command. */
    prompt?: string;
    /** Lines shown before "show more"; 0 disables truncation. */
    maxLines?: number;
    /** Full output visible (bindable). */
    expanded?: boolean;
    /** The host omitted output. Local expansion cannot recover it. */
    truncated?: boolean;
    truncatedLabel?: string;
    copyable?: boolean;
    /** Accessible name of the block. */
    label?: string;
    runningLabel?: string;
    /** Prefix of the exit status ("Exit 1"). */
    exitLabel?: string;
    showMoreLabel?: string;
    showLessLabel?: string;
    copyLabel?: string;
    copiedLabel?: string;
    /** Locale passed to CopyButton for its default labels. */
    locale?: string;
    class?: string;
  };

  let {
    output,
    command,
    exitCode,
    prompt = "$",
    maxLines = 12,
    truncated = false,
    truncatedLabel = "Output truncated",
    expanded = $bindable(false),
    copyable = true,
    label = "Terminal output",
    runningLabel = "Running",
    exitLabel = "Exit",
    showMoreLabel = "Show more",
    showLessLabel = "Show less",
    copyLabel = "Copy output",
    copiedLabel = "Copied",
    locale = "en",
    class: className,
    ...rest
  }: ChatTerminalOutputProps = $props();

  const uid = $props.id();
  const outputId = `st-chatTerminal-${uid}-output`;

  const lines = $derived(output.replace(/\n$/, "").split("\n"));
  const hiddenCount = $derived(maxLines > 0 ? Math.max(0, lines.length - maxLines) : 0);
  const isTruncated = $derived(hiddenCount > 0 && !expanded);
  const visibleOutput = $derived(isTruncated ? lines.slice(0, maxLines).join("\n") : lines.join("\n"));
  const runState = $derived(
    exitCode === null ? "none" : exitCode === undefined ? "running" : exitCode === 0 ? "success" : "failed"
  );
  const copyValue = $derived(command ? `${prompt} ${command}\n${output}` : output);

  const classes = () =>
    ["st-chatTerminal", `st-chatTerminal--${runState}`, className].filter(Boolean).join(" ");
</script>

<figure {...rest} class={classes()} aria-label={label} data-state={runState}>
  <figcaption class="st-chatTerminal__bar">
    <span class="st-chatTerminal__icon" aria-hidden="true"><Terminal size={14} /></span>
    {#if command}
      <code class="st-chatTerminal__command"><span class="st-chatTerminal__prompt" aria-hidden="true">{prompt}</span> {command}</code>
    {:else}
      <span class="st-chatTerminal__command st-chatTerminal__command--empty">{label}</span>
    {/if}
    <span class="st-chatTerminal__meta">
      {#if runState === "running"}
        <Tag size="sm" tone="info">{runningLabel}</Tag>
      {:else if runState !== "none"}
        <Tag size="sm" tone={runState === "success" ? "success" : "error"}>{exitLabel} {exitCode}</Tag>
      {/if}
      {#if copyable}
        <CopyButton value={copyValue} size="sm" label={copyLabel} {copiedLabel} {locale} />
      {/if}
    </span>
  </figcaption>
  <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
  <!-- Focusable so keyboard users can scroll long output (axe scrollable-region-focusable). -->
  <pre class="st-chatTerminal__output" id={outputId} tabindex="0"><code>{visibleOutput}</code></pre>
  {#if truncated}<p class="st-chatTerminal__notice">{truncatedLabel}</p>{/if}
  {#if hiddenCount > 0}
    <div class="st-chatTerminal__more">
      <button
        type="button"
        class="st-chatTerminal__moreButton"
        aria-expanded={expanded}
        aria-controls={outputId}
        onclick={() => (expanded = !expanded)}
      >
        {expanded ? showLessLabel : `${showMoreLabel} (+${hiddenCount})`}
      </button>
    </div>
  {/if}
</figure>

<style>
  .st-chatTerminal {
    box-sizing: border-box;
    background: var(--st-component-chatTerminal-background, var(--st-terminal-background, var(--st-semantic-surface-inverse)));
    border: 1px solid var(--st-component-chatTerminal-border, var(--st-semantic-border-subtle));
    border-radius: var(--st-component-chatTerminal-radius, var(--st-radius-md, 0.5rem));
    color: var(--st-component-chatTerminal-text, var(--st-terminal-foreground, var(--st-semantic-text-inverse)));
    margin: 0;
    min-width: 0;
    overflow: hidden;
    width: 100%;
  }

  .st-chatTerminal--failed {
    border-color: var(--st-component-chatTerminal-failedBorder, var(--st-semantic-status-failed, var(--st-semantic-feedback-error)));
  }

  .st-chatTerminal__bar {
    align-items: center;
    border-bottom: 1px solid var(--st-component-chatTerminal-border, var(--st-semantic-border-subtle));
    display: flex;
    gap: var(--st-spacing-2, 0.5rem);
    min-height: 2.5rem;
    padding: var(--st-spacing-1, 0.25rem) var(--st-spacing-2, 0.5rem) var(--st-spacing-1, 0.25rem) var(--st-spacing-3, 0.75rem);
  }

  .st-chatTerminal__icon {
    color: var(--st-terminal-muted, currentColor);
    display: inline-flex;
  }

  .st-chatTerminal__command {
    flex: 1 1 auto;
    font-family: var(--st-font-mono, monospace);
    font-size: 0.8125rem;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .st-chatTerminal__command--empty {
    color: var(--st-terminal-muted, currentColor);
    font-family: inherit;
  }

  .st-chatTerminal__prompt {
    color: var(--st-terminal-muted, currentColor);
    user-select: none;
  }

  .st-chatTerminal__meta {
    align-items: center;
    display: inline-flex;
    flex: 0 0 auto;
    gap: var(--st-spacing-2, 0.5rem);
  }

  .st-chatTerminal__output {
    font-family: var(--st-font-mono, monospace);
    font-size: 0.8125rem;
    line-height: 1.5;
    margin: 0;
    max-height: var(--st-component-chatTerminal-maxHeight, 28rem);
    overflow: auto;
    padding: var(--st-spacing-3, 0.75rem);
    white-space: pre;
  }

  .st-chatTerminal__output:focus-visible,
  .st-chatTerminal__moreButton:focus-visible {
    outline: var(--st-focus-width, 2px) solid var(--st-focus-color, var(--st-semantic-border-interactive));
    outline-offset: calc(-1 * var(--st-focus-width, 2px));
  }

  .st-chatTerminal__output code {
    font: inherit;
  }

  .st-chatTerminal__output code::selection {
    background: var(--st-terminal-selection);
  }

  .st-chatTerminal__notice {
    color: var(--st-terminal-muted, currentColor);
    font-size: 0.8125rem;
    margin: 0;
    padding: var(--st-spacing-2, 0.5rem) var(--st-spacing-3, 0.75rem);
  }

  .st-chatTerminal__more {
    border-top: 1px solid var(--st-component-chatTerminal-border, var(--st-semantic-border-subtle));
  }

  .st-chatTerminal__moreButton {
    background: transparent;
    border: 0;
    color: inherit;
    cursor: pointer;
    font: inherit;
    font-size: 0.8125rem;
    min-height: 2.25rem;
    padding: var(--st-spacing-1, 0.25rem) var(--st-spacing-3, 0.75rem);
    text-align: start;
    width: 100%;
  }

  .st-chatTerminal__moreButton:hover {
    background: var(--st-terminal-selection);
  }
</style>
