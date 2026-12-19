<script lang="ts">
  import type { Snippet } from "svelte";
  import type { HTMLAttributes } from "svelte/elements";
  import Button from "./Button.svelte";
  import CodeSnippet from "./CodeSnippet.svelte";
  import { Shield, ShieldCheck } from "./lucide/index.js";
  import { normalizePermissionChoices, type ChatCodeIntentMap, type ChatPermissionChoice } from "./chat-code.js";

  type PermissionIntent = ChatCodeIntentMap["st-permission-choice"];
  type ChatPermissionRequestProps = Omit<HTMLAttributes<HTMLElement>, "class" | "autofocus"> & {
    toolName: string;
    toolCallId?: string;
    /** Heading. Defaults to "Permission requested". */
    title?: string;
    /** Short human reason ("Run the test suite"). */
    reason?: string;
    /** Exact command / path the tool wants to run, rendered as inline code. */
    detail?: string;
    /** Supplied by the host. Omission never grants an action. */
    choices?: Array<string | ChatPermissionChoice>;
    approvalId?: string;
    scope?: string;
    expiresAt?: string | number;
    /** Only the host resolves a request. */
    value?: string;
    controlled?: boolean;
    cancelValue?: null;
    autofocus?: false;
    disabled?: boolean;
    pending?: boolean;
    error?: string;
    pendingLabel?: string;
    expiredLabel?: string;
    toolLabel?: string;
    /** Text before the chosen label once resolved. Defaults to "Decision". */
    resolvedLabel?: string;
    choicesLabel?: string;
    onchoose?: (value: string, choice: ChatPermissionChoice, intent: PermissionIntent) => void;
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
    value,
    approvalId,
    scope,
    expiresAt,
    controlled = true,
    cancelValue: _cancelValue,
    autofocus: _autofocus,
    pending = false,
    error,
    pendingLabel = "Waiting for confirmation",
    expiredLabel = "Request expired",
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
  const deadline = $derived(typeof expiresAt === "string" ? Date.parse(expiresAt) : expiresAt);
  let expired = $state(false);
  let submitted = $state<{ approvalId: string; toolCallId: string; error?: string }>();
  let actionsEl: HTMLDivElement | undefined = $state();
  const waiting = $derived(pending || !!submitted);
  const blocked = $derived(disabled || waiting || expired || isResolved || !controlled ||
    !approvalId?.trim() || !toolCallId?.trim() || !onchoose);

  const classes = () =>
    ["st-chatPermission", isResolved ? "st-chatPermission--resolved" : null, className]
      .filter(Boolean)
      .join(" ");

  // Lock synchronously on click. Only a new target or a host response
  // (pending, refusal, resolution) can release the local lock.
  $effect(() => {
    if (!submitted) return;
    if (approvalId !== submitted.approvalId || toolCallId !== submitted.toolCallId ||
        pending || isResolved || (error && error !== submitted.error)) {
      submitted = undefined;
    }
  });

  $effect(() => {
    const end = deadline;
    let timer: ReturnType<typeof setTimeout>;
    function update() {
      const remaining = end === undefined ? Infinity : end - Date.now();
      expired = end !== undefined && (!Number.isFinite(end) || remaining <= 0);
      if (end !== undefined && !expired) timer = setTimeout(update, Math.min(remaining, 2147483647));
    }
    update();
    return () => clearTimeout(timer);
  });

  function choose(choice: ChatPermissionChoice) {
    if (blocked || !approvalId || !toolCallId || !actionsEl?.isConnected) return;
    // A background tab can resume before its expiry timer fires.
    if (deadline !== undefined && !(Date.now() < deadline)) return;
    submitted = { approvalId, toolCallId, error };
    onchoose?.(choice.value, choice, { approvalId, toolCallId, value: choice.value });
  }

  function buttons(): HTMLButtonElement[] {
    return Array.from(actionsEl?.querySelectorAll<HTMLButtonElement>("button:not(:disabled)") ?? []);
  }

  function onKeydown(event: KeyboardEvent) {
    if (blocked) return;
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
  aria-describedby={reason || detail || scope ? descId : undefined}
  data-approval-id={approvalId}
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
  {#if reason || detail || scope}
    <div class="st-chatPermission__desc" id={descId}>
      {#if reason}<p class="st-chatPermission__reason">{reason}</p>{/if}
      {#if scope}<p class="st-chatPermission__reason">{scope}</p>{/if}
      {#if detail}<CodeSnippet code={detail} copyable={false} />{/if}
    </div>
  {/if}
  {@render children?.()}
  {#if isResolved}
    <p class="st-chatPermission__status" role="status">
      {resolvedLabel}: <strong>{chosen?.label ?? value}</strong>
    </p>
  {:else}
    {#if expired}
      <p class="st-chatPermission__status" role="status">{expiredLabel}</p>
    {:else if waiting}
      <p class="st-chatPermission__status" role="status">{pendingLabel}</p>
    {:else if error}
      <p class="st-chatPermission__status" role="alert">{error}</p>
    {/if}
    <div class="st-chatPermission__actions" aria-busy={waiting && !expired} role="group" aria-label={choicesLabel} bind:this={actionsEl}>
      {#each resolvedChoices as choice (choice.value)}
        <Button
          size="sm"
          variant={choice.variant ?? "secondary"}
          disabled={blocked}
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
    box-sizing: border-box;
    grid-template-columns: minmax(0, 1fr);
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
    grid-template-columns: minmax(0, 1fr);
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

  .st-chatPermission__status strong {
    color: var(--st-semantic-text-primary);
  }
</style>
