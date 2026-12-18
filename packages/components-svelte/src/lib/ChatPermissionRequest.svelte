<script lang="ts">
  import type { Snippet } from "svelte";
  import type { HTMLAttributes } from "svelte/elements";
  import Button from "./Button.svelte";
  import CodeSnippet from "./CodeSnippet.svelte";
  import { Shield, ShieldCheck } from "./lucide/index.js";
  import { normalizePermissionChoices, type ChatPermissionChoice } from "./chat-code.js";

  type ChatPermissionRequestProps = Omit<HTMLAttributes<HTMLElement>, "class"> & {
    toolName: string;
    toolCallId?: string;
    /** Heading. Defaults to "Permission requested". */
    title?: string;
    /** Short human reason ("Run the test suite"). */
    reason?: string;
    /** Exact command / path the tool wants to run, rendered as inline code. */
    detail?: string;
    /** Contract `choices: string[]` or rich choices; defaults to allow-once / allow-always / deny. */
    choices?: Array<string | ChatPermissionChoice>;
    /** Chosen value (bindable). Once set, the card is resolved and the buttons are disabled. */
    value?: string;
    /** Value chosen by Escape. Defaults to `deny` when that choice exists; `null` disables Escape. */
    cancelValue?: string | null;
    /** Move focus to the first choice on mount (for a request that blocks the session). */
    autofocus?: boolean;
    disabled?: boolean;
    toolLabel?: string;
    /** Text before the chosen label once resolved. Defaults to "Decision". */
    resolvedLabel?: string;
    choicesLabel?: string;
    onchoose?: (value: string, choice: ChatPermissionChoice) => void;
    children?: Snippet;
    class?: string;
  };

  let {
    toolName,
    toolCallId,
    title = "Permission requested",
    reason,
    detail,
    choices,
    value = $bindable(),
    cancelValue,
    autofocus = false,
    disabled = false,
    toolLabel = "Tool",
    resolvedLabel = "Decision",
    choicesLabel = "Permission choices",
    onchoose,
    children,
    class: className,
    ...rest
  }: ChatPermissionRequestProps = $props();

  const uid = $props.id();
  const titleId = `st-chatPermission-${uid}-title`;
  const descId = `st-chatPermission-${uid}-desc`;

  const resolvedChoices = $derived(normalizePermissionChoices(choices));
  const chosen = $derived(value === undefined ? undefined : resolvedChoices.find((c) => c.value === value));
  const isResolved = $derived(value !== undefined);
  const escapeValue = $derived(
    cancelValue === null
      ? undefined
      : cancelValue ?? resolvedChoices.find((c) => c.value === "deny")?.value
  );

  let actionsEl: HTMLDivElement | undefined = $state();
  let statusEl: HTMLParagraphElement | undefined = $state();

  const classes = () =>
    ["st-chatPermission", isResolved ? "st-chatPermission--resolved" : null, className]
      .filter(Boolean)
      .join(" ");

  $effect(() => {
    if (!autofocus || isResolved || disabled) return;
    actionsEl?.querySelector<HTMLButtonElement>("button")?.focus();
  });

  function choose(choice: ChatPermissionChoice) {
    if (isResolved || disabled) return;
    value = choice.value;
    onchoose?.(choice.value, choice);
    // The buttons become disabled: keep focus inside the card on the status line.
    queueMicrotask(() => statusEl?.focus());
  }

  function buttons(): HTMLButtonElement[] {
    return Array.from(actionsEl?.querySelectorAll<HTMLButtonElement>("button:not(:disabled)") ?? []);
  }

  function onKeydown(event: KeyboardEvent) {
    if (isResolved || disabled) return;
    if (event.key === "Escape" && escapeValue !== undefined) {
      const choice = resolvedChoices.find((c) => c.value === escapeValue);
      if (choice) {
        event.preventDefault();
        choose(choice);
      }
      return;
    }
    const keys = ["ArrowRight", "ArrowLeft", "ArrowDown", "ArrowUp", "Home", "End"];
    if (!keys.includes(event.key)) return;
    const list = buttons();
    const index = list.indexOf(document.activeElement as HTMLButtonElement);
    if (index === -1) return;
    event.preventDefault();
    let next = index;
    if (event.key === "ArrowRight" || event.key === "ArrowDown") next = (index + 1) % list.length;
    if (event.key === "ArrowLeft" || event.key === "ArrowUp") next = (index - 1 + list.length) % list.length;
    if (event.key === "Home") next = 0;
    if (event.key === "End") next = list.length - 1;
    list[next]?.focus();
  }
</script>

<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
<div
  {...rest}
  class={classes()}
  role="group"
  aria-labelledby={titleId}
  aria-describedby={reason || detail ? descId : undefined}
  data-tool-call-id={toolCallId}
  data-resolved={isResolved ? "true" : undefined}
  onkeydown={onKeydown}
>
  <div class="st-chatPermission__header">
    <span class="st-chatPermission__icon" aria-hidden="true">
      {#if isResolved}<ShieldCheck size={18} />{:else}<Shield size={18} />{/if}
    </span>
    <div class="st-chatPermission__heading">
      <p class="st-chatPermission__title" id={titleId}>{title}</p>
      <p class="st-chatPermission__tool">
        <span class="st-chatPermission__toolLabel">{toolLabel}</span>
        <code class="st-chatPermission__toolName">{toolName}</code>
      </p>
    </div>
  </div>
  {#if reason || detail}
    <div class="st-chatPermission__desc" id={descId}>
      {#if reason}<p class="st-chatPermission__reason">{reason}</p>{/if}
      {#if detail}<CodeSnippet code={detail} copyable={false} />{/if}
    </div>
  {/if}
  {@render children?.()}
  {#if isResolved}
    <p class="st-chatPermission__status" tabindex="-1" bind:this={statusEl} role="status">
      {resolvedLabel}: <strong>{chosen?.label ?? value}</strong>
    </p>
  {:else}
    <div class="st-chatPermission__actions" role="group" aria-label={choicesLabel} bind:this={actionsEl}>
      {#each resolvedChoices as choice (choice.value)}
        <Button
          size="sm"
          variant={choice.variant ?? "secondary"}
          {disabled}
          data-choice={choice.value}
          aria-label={`${choice.label}: ${toolName}`}
          onclick={() => choose(choice)}
        >
          {choice.label}
        </Button>
      {/each}
    </div>
  {/if}
</div>

<style>
  .st-chatPermission {
    background: var(--st-component-chatPermission-background, var(--st-semantic-surface-default));
    border: 1px solid var(--st-component-chatPermission-border, var(--st-semantic-status-pending, var(--st-semantic-feedback-warning)));
    border-radius: var(--st-component-chatPermission-radius, var(--st-radius-md, 0.5rem));
    color: var(--st-semantic-text-primary);
    display: grid;
    font-size: 0.875rem;
    gap: var(--st-spacing-3, 0.75rem);
    min-width: 0;
    padding: var(--st-spacing-3, 0.75rem) var(--st-spacing-4, 1rem);
    width: 100%;
  }

  .st-chatPermission--resolved {
    border-color: var(--st-component-chatPermission-resolvedBorder, var(--st-semantic-border-subtle));
  }

  .st-chatPermission__header {
    align-items: flex-start;
    display: flex;
    gap: var(--st-spacing-2, 0.5rem);
  }

  .st-chatPermission__icon {
    color: var(--st-semantic-status-pending, var(--st-semantic-feedback-warning));
    display: inline-flex;
    padding-top: 0.125rem;
  }

  .st-chatPermission--resolved .st-chatPermission__icon {
    color: var(--st-semantic-text-secondary);
  }

  .st-chatPermission__heading {
    display: grid;
    gap: 0.125rem;
    min-width: 0;
  }

  .st-chatPermission__title {
    font-weight: 650;
    margin: 0;
  }

  .st-chatPermission__tool {
    align-items: baseline;
    color: var(--st-semantic-text-secondary);
    display: flex;
    flex-wrap: wrap;
    gap: var(--st-spacing-1, 0.25rem);
    margin: 0;
  }

  .st-chatPermission__toolLabel {
    font-size: 0.75rem;
  }

  .st-chatPermission__toolName {
    color: var(--st-semantic-text-primary);
    font-family: var(--st-font-mono, monospace);
  }

  .st-chatPermission__desc {
    display: grid;
    gap: var(--st-spacing-2, 0.5rem);
    min-width: 0;
  }

  .st-chatPermission__reason {
    line-height: 1.5;
    margin: 0;
  }

  .st-chatPermission__actions {
    display: flex;
    flex-wrap: wrap;
    gap: var(--st-spacing-2, 0.5rem);
  }

  .st-chatPermission__status {
    color: var(--st-semantic-text-secondary);
    margin: 0;
  }

  .st-chatPermission__status:focus-visible {
    outline: var(--st-focus-width, 2px) solid var(--st-focus-color, var(--st-semantic-border-interactive));
    outline-offset: var(--st-focus-offset, 2px);
  }

  .st-chatPermission__status strong {
    color: var(--st-semantic-text-primary);
  }
</style>
