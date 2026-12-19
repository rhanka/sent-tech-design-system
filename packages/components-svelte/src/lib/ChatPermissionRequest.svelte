<script lang="ts">
  import { tick, type Snippet } from "svelte";
  import type { HTMLAttributes } from "svelte/elements";
  import Button from "./Button.svelte";
  import CodeSnippet from "./CodeSnippet.svelte";
  import { Shield, ShieldCheck } from "./lucide/index.js";
  import {
    analyzePermissionRequest, normalizePermissionChoices, permissionOutcomeText, resolvePermissionLabels,
    type ChatCodeIntentMap, type ChatPermissionChoice, type ChatPermissionLabelOverrides, type ChatPermissionOutcome,
    type ChatPermissionPersistence, type ChatPermissionResolvedChoice, type ChatPermissionReviewCancel
  } from "./chat-code.js";

  type PermissionIntent = ChatCodeIntentMap["st-permission-choice"];
  type ReviewIntent = ChatCodeIntentMap["st-permission-review"];
  type ChatPermissionRequestProps = Omit<HTMLAttributes<HTMLElement>, "class" | "autofocus"> & {
    toolName: string;
    toolCallId?: string;
    /** Heading. Defaults to `labels.title` ("Permission requested"). */
    title?: string;
    /** Short human reason ("Run the test suite"). */
    reason?: string;
    /** Exact command / path the tool wants to run, rendered as inline code. */
    detail?: string;
    /**
     * Ordered `approval_required.choices[]` from the CLI, or legacy string ids.
     * Order, count and effects are kept. Omission never grants an action.
     */
    choices?: Array<string | ChatPermissionChoice>;
    approvalId?: string;
    scope?: string;
    expiresAt?: string | number;
    /** Operation the CLI asks for. Defaults to the tool name in the terms review. */
    operation?: string;
    /** Exact target of this call. */
    target?: string;
    /** Workstation shown in the terms review. Required for a reusable choice. */
    device?: string;
    session?: string;
    /** Opaque offer revision, echoed in intents. A change cancels an open review. */
    offerRevision?: string;
    /** Leaves the whole request on the device with this read-only reason. */
    fallbackReason?: string;
    /** Delivery after an answer: `pending` (HTTP 202), then `applied`, `denied` or `uncertain`. */
    outcome?: ChatPermissionOutcome;
    /** What the CLI saved. Only `saved` shows "Rule saved". */
    persistence?: ChatPermissionPersistence;
    /** Only the host resolves a request. */
    value?: string;
    controlled?: boolean;
    cancelValue?: null;
    autofocus?: false;
    disabled?: boolean;
    pending?: boolean;
    error?: string;
    /** FR or EN copy. `PERMISSION_LABELS_FR` is exported; English is the default. */
    labels?: ChatPermissionLabelOverrides;
    pendingLabel?: string;
    expiredLabel?: string;
    toolLabel?: string;
    /** Text before the chosen label once resolved. Defaults to `labels.decision`. */
    resolvedLabel?: string;
    choicesLabel?: string;
    onchoose?: (value: string, choice: ChatPermissionResolvedChoice, intent: PermissionIntent) => void;
    /** Review opened or cancelled. Not an answer. */
    onreview?: (intent: ReviewIntent) => void;
    children?: Snippet;
    class?: string;
  };

  let {
    toolName,
    toolCallId,
    title,
    reason,
    detail,
    choices,
    value,
    approvalId,
    scope,
    expiresAt,
    operation,
    target,
    device,
    session,
    offerRevision,
    fallbackReason,
    outcome,
    persistence,
    controlled = true,
    cancelValue: _cancelValue,
    autofocus: _autofocus,
    pending = false,
    error,
    labels: labelOverrides,
    pendingLabel,
    expiredLabel,
    disabled = false,
    toolLabel,
    resolvedLabel,
    choicesLabel,
    onchoose,
    onreview,
    children,
    class: className,
    ...rest
  }: ChatPermissionRequestProps = $props();

  const uid = $props.id();
  const titleId = `st-chatPermission-${uid}-title`;
  const descId = `st-chatPermission-${uid}-desc`;
  const reviewId = `st-chatPermission-${uid}-review`;

  const labels = $derived(resolvePermissionLabels(labelOverrides));
  const analysis = $derived(analyzePermissionRequest(
    { choices, detail, device, approvalId, toolCallId, fallbackReason, responder: !!onchoose }, labels
  ));
  const resolvedChoices = $derived(analysis.choices);
  const chosen = $derived(value === undefined ? undefined
    : normalizePermissionChoices(choices, labels).find((c) => c.value === value));
  const isResolved = $derived(value !== undefined);
  const result = $derived(permissionOutcomeText(outcome, persistence, labels));
  const final = $derived(isResolved || result.final);
  const deadline = $derived(typeof expiresAt === "string" ? Date.parse(expiresAt) : expiresAt);
  let expired = $state(false);
  let submitted = $state<{ approvalId: string; toolCallId: string; error?: string }>();
  let review = $state.raw<{
    choice: ChatPermissionResolvedChoice; approvalId: string; toolCallId: string; offerRevision?: string;
    /** Card terms shown in the review; compared only when the host sends no offerRevision. */
    terms: string;
  }>();
  /** Focus inside the review right before the last DOM update that may unmount it. */
  let reviewFocusBeforeUpdate = false;
  let actionsEl: HTMLDivElement | undefined = $state();
  let reviewEl: HTMLElement | undefined = $state();
  let reviewTitleEl: HTMLElement | undefined = $state();
  let titleEl: HTMLElement | undefined = $state();
  let cardEl: HTMLDivElement | undefined = $state();
  const waiting = $derived(pending || outcome === "pending" || !!submitted);
  const blocked = $derived(disabled || waiting || expired || final || !controlled || !!analysis.fallback ||
    !approvalId?.trim() || !toolCallId?.trim() || !onchoose);
  const fallbackText = $derived(analysis.fallback === "host" ? fallbackReason
    : analysis.fallback ? labels.fallbackReasons[analysis.fallback] : undefined);
  const statusText = $derived(final ? undefined : expired ? (expiredLabel ?? labels.expired)
    : waiting ? (pendingLabel ?? labels.pending) : undefined);

  const classes = () =>
    ["st-chatPermission", final ? "st-chatPermission--resolved" : null, className]
      .filter(Boolean)
      .join(" ");

  // Lock synchronously on click. Only a new target or a host response
  // (pending, refusal, resolution) can release the local lock.
  $effect(() => {
    if (!submitted) return;
    if (approvalId !== submitted.approvalId || toolCallId !== submitted.toolCallId ||
        pending || outcome !== undefined || isResolved || (error && error !== submitted.error)) {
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

  const cardTerms = $derived(JSON.stringify([device, session, operation, target, detail]));

  // A resolution, a terminal outcome or a fallback unmounts the review before the
  // closing effect runs: record whether it held focus while it is still in the DOM.
  $effect.pre(() => {
    void [review, final, analysis.fallback];
    reviewFocusBeforeUpdate = !!reviewEl?.isConnected && reviewEl.contains(document.activeElement);
  });

  // Expiry, loss of control or any material change closes the review without an answer.
  $effect(() => {
    if (!review) return;
    const current = resolvedChoices.find((c) => c.value === review!.choice.value);
    let cause: ChatPermissionReviewCancel | undefined;
    if (expired) cause = "expired";
    else if (review.approvalId !== approvalId || review.toolCallId !== toolCallId ||
      review.offerRevision !== offerRevision || !current || JSON.stringify(current) !== JSON.stringify(review.choice) ||
      // Without an offerRevision, any change to the reviewed card terms is material.
      (review.offerRevision === undefined && review.terms !== cardTerms)) cause = "changed";
    else if (blocked) cause = "control";
    if (cause) closeReview(cause, false);
  });

  function intentFor(choice: ChatPermissionResolvedChoice, reviewed: boolean): PermissionIntent {
    return {
      approvalId: approvalId!, toolCallId: toolCallId!, value: choice.value,
      ...(analysis.structured ? { choiceId: choice.value } : {}),
      ...(offerRevision !== undefined ? { offerRevision } : {}),
      ...(reviewed ? { reviewed: true as const } : {})
    };
  }

  function live(el: HTMLElement | undefined) {
    // A background tab can resume before its expiry timer fires.
    return !blocked && !!approvalId && !!toolCallId && !!el?.isConnected &&
      (deadline === undefined || Date.now() < deadline);
  }

  function choose(choice: ChatPermissionResolvedChoice) {
    if (!live(actionsEl) || review) return;
    if (choice.reusable) {
      // First press only opens the terms review.
      review = { choice, approvalId: approvalId!, toolCallId: toolCallId!, offerRevision, terms: cardTerms };
      onreview?.({ approvalId: approvalId!, toolCallId: toolCallId!, choiceId: choice.value,
        ...(offerRevision !== undefined ? { offerRevision } : {}), open: true });
      void tick().then(() => reviewTitleEl?.focus());
      return;
    }
    submitted = { approvalId: approvalId!, toolCallId: toolCallId!, error };
    onchoose?.(choice.value, choice, intentFor(choice, false));
  }

  function confirm() {
    const open = review;
    if (!open || !live(reviewEl) || open.approvalId !== approvalId || open.toolCallId !== toolCallId ||
      open.offerRevision !== offerRevision) return;
    review = undefined;
    submitted = { approvalId: approvalId!, toolCallId: toolCallId!, error };
    onchoose?.(open.choice.value, open.choice, intentFor(open.choice, true));
    void restoreFocus(open.choice.value);
  }

  function closeReview(cause: ChatPermissionReviewCancel, user: boolean) {
    const open = review;
    if (!open) return;
    const hadFocus = (!!reviewEl?.isConnected && reviewEl.contains(document.activeElement)) || reviewFocusBeforeUpdate;
    reviewFocusBeforeUpdate = false;
    review = undefined;
    onreview?.({ approvalId: open.approvalId, toolCallId: open.toolCallId, choiceId: open.choice.value,
      ...(open.offerRevision !== undefined ? { offerRevision: open.offerRevision } : {}), open: false, reason: cause });
    if (user || hadFocus) void restoreFocus(open.choice.value);
  }

  async function restoreFocus(choiceValue: string) {
    await tick();
    const origin = buttons(true).find((b) => b.dataset.choice === choiceValue);
    if (origin && !origin.disabled) origin.focus();
    else titleEl?.focus();
  }

  function buttons(all = false): HTMLButtonElement[] {
    const root = review ? reviewEl : actionsEl;
    return Array.from(root?.querySelectorAll<HTMLButtonElement>(all ? "button" : "button:not(:disabled)") ?? []);
  }

  // A direct listener (not a delegated one) so Escape can stop at the card during review.
  $effect(() => {
    const el = cardEl;
    if (!el) return;
    el.addEventListener("keydown", onKeydown);
    return () => el.removeEventListener("keydown", onKeydown);
  });

  function onKeydown(event: KeyboardEvent) {
    if (review && event.key === "Escape") {
      // Escape backs out of the review; it never answers.
      event.preventDefault();
      event.stopPropagation();
      closeReview("escape", true);
      return;
    }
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

  /** A blank optional term reads as not reported, never as an empty cell. */
  function reported(text: string | undefined): string {
    return text?.trim() ? text : labels.notReported;
  }

  function lifetimeLabel(choice: ChatPermissionResolvedChoice): string {
    return choice.lifetime ? labels.lifetimes[choice.lifetime] : "";
  }
</script>

<div
  {...rest}
  class={classes()}
  role="group"
  aria-labelledby={titleId}
  aria-describedby={reason || detail || scope || operation || target ? descId : undefined}
  data-approval-id={approvalId}
  data-tool-call-id={toolCallId}
  data-resolved={final ? "true" : undefined}
  data-outcome={outcome}
  bind:this={cardEl}
>
  <div class="st-chatPermission__header">
    <span class="st-chatPermission__icon" aria-hidden="true">
      {#if final}<ShieldCheck size={18} />{:else}<Shield size={18} />{/if}
    </span>
    <div class="st-chatPermission__heading">
      <p class="st-chatPermission__title" id={titleId} tabindex="-1" bind:this={titleEl}>{title ?? labels.title}</p>
      <p class="st-chatPermission__tool">
        <span class="st-chatPermission__toolLabel">{toolLabel ?? labels.tool}</span>
        <code class="st-chatPermission__toolName">{toolName}</code>
      </p>
    </div>
  </div>
  {#if reason || detail || scope || operation || target}
    <div class="st-chatPermission__desc" id={descId}>
      {#if operation}<p class="st-chatPermission__reason st-chatPermission__operation">{operation}</p>{/if}
      {#if reason}<p class="st-chatPermission__reason">{reason}</p>{/if}
      {#if scope}<p class="st-chatPermission__reason st-chatPermission__scope">{scope}</p>{/if}
      {#if target}
        <p class="st-chatPermission__reason st-chatPermission__target">
          {labels.target}: <code>{target}</code>
        </p>
      {/if}
      {#if detail}<CodeSnippet code={detail} copyable={false} />{/if}
    </div>
  {/if}
  {@render children?.()}
  {#if isResolved || statusText || result.delivery || result.saved}
    <p class="st-chatPermission__status" role="status">
      {#if isResolved}{resolvedLabel ?? labels.decision}: <strong>{chosen?.label ?? value}</strong>{:else if statusText}{statusText}{/if}
      {#if result.delivery}<span class="st-chatPermission__outcome" data-outcome={outcome}>{result.delivery}</span>{/if}
      {#if result.saved}<span class="st-chatPermission__persistence" data-persistence={persistence}>{result.saved}</span>{/if}
    </p>
  {/if}
  {#if !final}
    {#if error}
      <p class="st-chatPermission__status" role="alert">{error}</p>
    {/if}
    {#if analysis.fallback}
      <div class="st-chatPermission__fallback" data-fallback={analysis.fallback}>
        <p class="st-chatPermission__fallbackReason">{fallbackText}</p>
        <p class="st-chatPermission__fallbackAction"><strong>{labels.fallbackAction}</strong></p>
      </div>
    {:else if review}
      {@const choice = review.choice}
      <section class="st-chatPermission__review" aria-labelledby={reviewId} bind:this={reviewEl} data-choice={choice.value}>
        <p class="st-chatPermission__reviewTitle" id={reviewId} tabindex="-1" bind:this={reviewTitleEl}>
          {labels.reviewTitle}: <strong>{choice.label}</strong>
        </p>
        <dl class="st-chatPermission__terms">
          <div><dt>{labels.device}</dt><dd>{device}</dd></div>
          <div><dt>{labels.session}</dt><dd>{reported(session)}</dd></div>
          <div><dt>{labels.operation}</dt><dd>{operation ?? toolName}</dd></div>
          {#if target}<div><dt>{labels.target}</dt><dd><code>{target}</code></dd></div>{/if}
          <div>
            <dt>{labels.subjects}</dt>
            <dd>
              {#if choice.scope}<span class="st-chatPermission__termScope">{choice.scope}</span>{/if}
              <ul class="st-chatPermission__subjects">
                {#each choice.subjects ?? [] as subject, index (index)}<li><code>{subject}</code></li>{/each}
              </ul>
            </dd>
          </div>
          <div><dt>{labels.account}</dt><dd>{reported(choice.account)}</dd></div>
          <div><dt>{labels.destination}</dt><dd>{choice.destination}</dd></div>
          <div><dt>{labels.lifetime}</dt><dd>{lifetimeLabel(choice)}</dd></div>
          <div><dt>{labels.affects}</dt><dd>{reported(choice.affects)}</dd></div>
        </dl>
        <div class="st-chatPermission__actions" role="group" aria-label={labels.reviewTitle}>
          <Button size="sm" variant="secondary" data-review="back" onclick={() => closeReview("back", true)}>{labels.back}</Button>
          <Button size="sm" variant="primary" data-review="confirm" aria-label={`${labels.confirm}: ${choice.label}`}
            onclick={confirm}>{labels.confirm}</Button>
        </div>
      </section>
    {:else}
      <div class="st-chatPermission__actions" aria-busy={waiting && !expired} role="group" aria-label={choicesLabel ?? labels.choices} bind:this={actionsEl}>
        {#each resolvedChoices as choice (choice.value)}
          <Button
            size="sm"
            variant={choice.variant ?? "secondary"}
            disabled={blocked}
            data-choice={choice.value}
            data-effect={choice.effect}
            data-lifetime={choice.lifetime}
            aria-label={`${choice.label}: ${toolName}`}
            onclick={() => choose(choice)}
          >
            {choice.label}
          </Button>
        {/each}
      </div>
    {/if}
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

  .st-chatPermission__title:focus-visible,
  .st-chatPermission__reviewTitle:focus-visible {
    outline: var(--st-focus-width, 2px) solid var(--st-focus-color, var(--st-semantic-border-interactive));
    outline-offset: var(--st-focus-offset, 2px);
  }

  .st-chatPermission__outcome,
  .st-chatPermission__persistence {
    color: var(--st-semantic-text-primary);
    display: block;
    font-weight: 600;
  }

  .st-chatPermission__outcome[data-outcome="uncertain"],
  .st-chatPermission__outcome[data-outcome="denied"],
  .st-chatPermission__persistence[data-persistence="uncertain"],
  .st-chatPermission__persistence[data-persistence="not_saved"] {
    color: var(--st-semantic-status-pending, var(--st-semantic-feedback-warning));
  }

  .st-chatPermission__fallback,
  .st-chatPermission__review {
    background: var(--st-component-chatPermission-panelBackground, var(--st-semantic-surface-subtle));
    border: 1px solid var(--st-semantic-border-subtle);
    border-radius: var(--st-radius-small, 0.375rem);
    display: grid;
    gap: var(--st-spacing-2, 0.5rem);
    min-width: 0;
    padding: var(--st-spacing-2, 0.5rem) var(--st-spacing-3, 0.75rem);
  }

  .st-chatPermission__fallbackReason,
  .st-chatPermission__fallbackAction,
  .st-chatPermission__reviewTitle {
    line-height: 1.5;
    margin: 0;
  }

  .st-chatPermission__terms {
    display: grid;
    gap: var(--st-spacing-1, 0.25rem);
    margin: 0;
  }

  .st-chatPermission__terms > div {
    display: grid;
    gap: var(--st-spacing-2, 0.5rem);
    grid-template-columns: minmax(7rem, 30%) minmax(0, 1fr);
  }

  .st-chatPermission__terms dt {
    color: var(--st-semantic-text-secondary);
  }

  .st-chatPermission__terms dd {
    margin: 0;
    min-width: 0;
    overflow-wrap: anywhere;
  }

  .st-chatPermission__terms code,
  .st-chatPermission__target code {
    font-family: var(--st-font-mono, monospace);
  }

  .st-chatPermission__subjects {
    margin: 0;
    padding-left: var(--st-spacing-4, 1rem);
  }

  .st-chatPermission__status strong {
    color: var(--st-semantic-text-primary);
  }
</style>
