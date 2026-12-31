<script lang="ts">
  import type { Snippet } from "svelte";
  import type { HTMLAttributes } from "svelte/elements";
  import Button from "./Button.svelte";
  import ChatRequestCard from "./ChatRequestCard.svelte";
  import ChatRequestActions from "./ChatRequestActions.svelte";
  import { MessageSquare } from "./lucide/index.js";
  import {
    buildChatQuestionAnswers,
    chatQuestionFallback,
    initialChatQuestionValues,
    resolveChatQuestionLabels,
    validateChatQuestionField,
    type ChatQuestionAction,
    type ChatQuestionActionKind,
    type ChatQuestionAnswer,
    type ChatQuestionField,
    type ChatQuestionIntent,
    type ChatQuestionLabelOverrides,
    type ChatQuestionOutcome,
    type ChatQuestionValue
  } from "./chat-code.js";

  type ChatQuestionProps = Omit<HTMLAttributes<HTMLElement>, "class" | "autofocus" | "title"> & {
    /** Browser alias of the form. Required to answer. */
    questionId?: string;
    /** Echoed unchanged in the intent. */
    offerRevision?: string;
    /** Heading. Defaults to the locale title. */
    title?: string;
    isBlocking?: boolean;
    /** Ordered actions authorized by the CLI: exactly one `submit`, optional cancel, decline or skip. */
    actions?: ChatQuestionAction[];
    /** Ordered fields of the single form. */
    fields?: ChatQuestionField[];
    expiresAt?: string | number;
    disabled?: boolean;
    /** Host: the answer is in flight. */
    pending?: boolean;
    /** Host: delivery outcome. Locks the form. */
    outcome?: ChatQuestionOutcome;
    /** Compact chat layout. Supplied answers are shown only after delivery. */
    compact?: boolean;
    answers?: ChatQuestionAnswer[];
    /** Host refusal. Re-enables the form. */
    error?: string;
    /** Host reason to keep the request on the device. Forces the fallback. */
    unavailableReason?: string;
    /** Selects the default labels (English or French). */
    locale?: "en" | "fr";
    labels?: ChatQuestionLabelOverrides;
    onanswer?: (intent: ChatQuestionIntent) => void;
    children?: Snippet;
    class?: string;
  };

  let {
    questionId,
    offerRevision,
    title,
    isBlocking = false,
    actions,
    fields,
    expiresAt,
    disabled = false,
    pending = false,
    outcome,
    compact = false,
    answers,
    error,
    unavailableReason,
    locale = "en",
    labels,
    onanswer,
    children,
    class: className,
    ...rest
  }: ChatQuestionProps = $props();

  const uid = $props.id();
  const base = `st-chatQuestion-${uid}`;

  const text = $derived(resolveChatQuestionLabels(locale, labels));
  const fallback = $derived(unavailableReason ? "unavailable" : chatQuestionFallback(fields, actions));
  const formFields = $derived(fallback ? [] : (fields ?? []));
  const formActions = $derived.by(() => {
    if (fallback || !actions) return [];
    const first = actions[0];
    const second = actions[1];
    return actions.length === 2 && first?.kind !== "submit" && second?.kind === "submit"
      ? [second, first]
      : actions;
  });
  // Resolve the stored IDs with the current language when revisiting a session.
  const receipt = $derived.by(() => {
    if (!compact || outcome !== "applied" || fallback || !answers) return undefined;
    return formFields.flatMap(field => {
      const answer = answers.find(entry => entry.fieldId === field.fieldId);
      if (!answer) return [];
      const value = answer.type === "text" ? answer.text : field.options
        ?.filter(option => answer.optionIds.includes(option.optionId)).map(option => option.label).join(", ");
      return value ? [{ field, value }] : [];
    });
  });

  let cardEl = $state<HTMLDivElement>();
  let values = $state<Record<string, ChatQuestionValue>>({});
  let attempted = $state(false);
  let seenKey = "";
  // A new question, revision or field set, or leaving the fallback, starts again from the CLI defaults.
  $effect.pre(() => {
    const key = JSON.stringify([questionId, offerRevision, fields, !fallback]);
    if (key === seenKey) return;
    seenKey = key;
    values = fallback ? {} : initialChatQuestionValues(fields ?? []);
    attempted = false;
  });

  const deadline = $derived(typeof expiresAt === "string" ? Date.parse(expiresAt) : expiresAt);
  let expired = $state(false);
  let submitted = $state<{ key: string; error?: string }>();
  let formEl: HTMLFormElement | undefined = $state();
  const offerKey = $derived(JSON.stringify([questionId, offerRevision]));
  const waiting = $derived(pending || !!submitted);
  const frozen = $derived(disabled || expired || outcome !== undefined || !questionId?.trim() || !onanswer);
  const errors = $derived(formFields.map((field) => validateChatQuestionField(field, values[field.fieldId], text)));

  // A new target or a host response (pending, refusal, outcome) releases the local lock.
  $effect(() => {
    if (submitted && (offerKey !== submitted.key || pending || outcome !== undefined ||
        (error && error !== submitted.error))) submitted = undefined;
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

  const statusText = $derived(
    outcome === "applied" ? text.applied
      : outcome === "uncertain" ? text.uncertain
        : expired ? text.expired
          : waiting ? text.pending
            : ""
  );

  function act(action: ChatQuestionAction) {
    if (frozen || waiting || !questionId || !formEl?.isConnected) return;
    if (deadline !== undefined && !(Date.now() < deadline)) return;
    const kind = action.kind as ChatQuestionActionKind;
    const intent: ChatQuestionIntent = { questionId, actionId: action.actionId, kind };
    if (offerRevision !== undefined) intent.offerRevision = offerRevision;
    if (kind === "submit") {
      attempted = true;
      const invalid = errors.findIndex(Boolean);
      if (invalid !== -1) {
        // Focus moves only in answer to the user's own submit.
        formEl.querySelector<HTMLElement>(`[data-field-index="${invalid}"] :is(input, textarea)`)?.focus();
        return;
      }
      intent.answers = buildChatQuestionAnswers(formFields, $state.snapshot(values));
    }
    submitted = { key: offerKey, error };
    onanswer?.(intent);
  }

  function onSubmit(event: SubmitEvent) {
    event.preventDefault();
    const submit = formActions.find((action) => action.kind === "submit");
    if (submit) act(submit);
  }

  function toggle(field: ChatQuestionField, optionId: string, checked: boolean) {
    if (frozen || waiting) return;
    const current = values[field.fieldId];
    const others = Array.isArray(current) && field.type === "multiple-choice" ? current.filter((id) => id !== optionId) : [];
    values[field.fieldId] = checked ? [...others, optionId] : others;
  }

  function isChecked(field: ChatQuestionField, optionId: string): boolean {
    const current = values[field.fieldId];
    return Array.isArray(current) && current.includes(optionId);
  }

  const textInput = (field: ChatQuestionField) => (event: Event) => {
    if (frozen || waiting) return;
    values[field.fieldId] = (event.currentTarget as HTMLInputElement | HTMLTextAreaElement).value;
  };

  const describedBy = (index: number, field: ChatQuestionField) =>
    [field.description && `${base}-f${index}-desc`, attempted && errors[index] && `${base}-f${index}-error`]
      .filter(Boolean)
      .join(" ") || undefined;
</script>

{#snippet legend(field: ChatQuestionField)}
  {#if field.header}<span class="st-chatQuestion__meta">{field.header}</span>{/if}
  <span>{field.prompt}</span>
  <span class="st-chatQuestion__meta">{field.required ? text.required : text.optional}</span>
{/snippet}

<ChatRequestCard
  {...rest}
  class={["st-chatQuestion", className].filter(Boolean).join(" ")}
  kind="question" {compact} centered={Boolean(fallback)} title={title ?? text.title} titleId={`${base}-title`}
  bind:element={cardEl}
  resolved={outcome === "applied"}
  summary={receipt ? [...receipt.map(entry => entry.value), text.applied].join(" · ") : undefined}
  aria-describedby={isBlocking ? `${base}-blocking` : undefined}
  data-question-id={questionId}
  data-blocking={isBlocking ? "true" : "false"}
  data-fallback={fallback}
  data-outcome={outcome}
>
  {#snippet icon()}<MessageSquare size={18} />{/snippet}
  {#snippet subtitle()}
    {#if isBlocking}<p class="st-chatQuestion__meta" id={`${base}-blocking`}>{text.blocking}</p>{/if}
  {/snippet}
  {@render children?.()}
  {#if fallback}
    <div class="st-chatQuestion__stack" role="note">
      <p>{unavailableReason || text.unsupported}</p>
      <p><strong>{text.answerOnDevice}</strong></p>
    </div>
  {:else if receipt}
    <dl class="st-chatQuestion__stack">
      {#each receipt as entry (entry.field.fieldId)}
        <div>
          <dt class="st-chatQuestion__title">{entry.field.prompt}</dt>
          <dd>{entry.value}</dd>
        </div>
      {/each}
    </dl>
  {:else}
    <form class="st-chatQuestion__stack" novalidate bind:this={formEl} onsubmit={onSubmit}>
      {#each formFields as field, index (field.fieldId)}
        {@const message = attempted ? errors[index] : undefined}
        {@const id = `${base}-f${index}`}
        {#if field.type === "text"}
          <div class="st-chatQuestion__stack" data-field-id={field.fieldId} data-field-index={index}>
            <label class="st-chatQuestion__title" for={`${id}-input`}>{@render legend(field)}</label>
            {#if field.description}<p class="st-chatQuestion__meta" id={`${id}-desc`}>{field.description}</p>{/if}
            <svelte:element
              this={field.multiline ? "textarea" : "input"}
              class="st-chatQuestion__input"
              id={`${id}-input`}
              placeholder={field.placeholder}
              value={values[field.fieldId] ?? ""}
              disabled={frozen || waiting}
              required={field.required}
              aria-invalid={message ? "true" : undefined}
              aria-describedby={describedBy(index, field)}
              oninput={textInput(field)}
            />
            {#if message}<p class="st-chatQuestion__error" id={`${id}-error`}>{message}</p>{/if}
          </div>
        {:else}
          <fieldset
            class="st-chatQuestion__stack"
            data-field-id={field.fieldId}
            data-field-index={index}
            data-field-type={field.type}
            aria-describedby={describedBy(index, field)}
          >
            <legend class="st-chatQuestion__title">{@render legend(field)}</legend>
            {#if field.description}<p class="st-chatQuestion__meta" id={`${id}-desc`}>{field.description}</p>{/if}
            {#each field.options ?? [] as option, optionIndex (option.optionId)}
              <label class="st-chatQuestion__row" data-option-id={option.optionId}>
                <input
                  type={field.type === "single-choice" ? "radio" : "checkbox"}
                  name={id}
                  checked={isChecked(field, option.optionId)}
                  disabled={frozen || waiting}
                  aria-invalid={message ? "true" : undefined}
                  aria-describedby={option.description ? `${id}-o${optionIndex}` : undefined}
                  onchange={(event) => toggle(field, option.optionId, event.currentTarget.checked)}
                />
                <span class="st-chatQuestion__stack">
                  <span>{option.label}{#if option.recommended}{" "}<strong class="st-chatQuestion__recommended">({text.recommended})</strong>{/if}</span>
                  {#if option.description}<span class="st-chatQuestion__meta" id={`${id}-o${optionIndex}`}>{option.description}</span>{/if}
                </span>
              </label>
            {/each}
            {#if message}<p class="st-chatQuestion__error" id={`${id}-error`}>{message}</p>{/if}
          </fieldset>
        {/if}
      {/each}
      {#if statusText}
        <p class="st-chatQuestion__meta" role="status">{statusText}</p>
      {:else if error}
        <p class="st-chatQuestion__error" role="alert">{error}</p>
      {/if}
      {#if outcome === undefined}
        <ChatRequestActions class="st-chatQuestion__row st-chatQuestion__actions" label={text.actions} busy={waiting && !expired}>
          {#each formActions as action (action.actionId)}
            <Button
              size="sm"
              type={action.kind === "submit" ? "submit" : "button"}
              variant={action.variant ?? (action.kind === "submit" ? "primary" : "ghost")}
              disabled={frozen}
              aria-disabled={waiting && !frozen ? "true" : undefined}
              data-action-id={action.actionId}
              data-action-kind={action.kind}
              onclick={action.kind === "submit" ? undefined : () => act(action)}
            >
              {action.label}
            </Button>
          {/each}
        </ChatRequestActions>
      {/if}
    </form>
  {/if}
</ChatRequestCard>

<style>
  .st-chatQuestion__stack {
    display: grid;
    gap: var(--st-spacing-2, 0.5rem);
    margin: 0;
    min-width: 0;
  }

  fieldset.st-chatQuestion__stack {
    border: 0;
    padding: 0;
  }

  p, dd { margin: 0; }
  dd { overflow-wrap: anywhere; white-space: pre-wrap; }

  .st-chatQuestion__row,
  .st-chatQuestion__title {
    align-items: flex-start;
    display: flex;
    flex-wrap: wrap;
    gap: var(--st-spacing-2, 0.5rem);
  }

  .st-chatQuestion__title {
    font-weight: 600;
    padding: 0;
  }

  .st-chatQuestion__meta {
    color: var(--st-semantic-text-secondary);
    font-weight: 400;
  }
  .st-chatQuestion__recommended { color: var(--st-semantic-text-secondary); font-weight: 600; }
  :global(.st-chatRequest.compact) legend { margin-block-end: .25rem; }
  :global(.st-chatRequest.compact) label.st-chatQuestion__row { cursor: pointer; flex-wrap: nowrap; }
  :global(.st-chatRequest.compact) label.st-chatQuestion__row .st-chatQuestion__stack { gap: .125rem; }
  :global(.st-chatRequest.compact) label.st-chatQuestion__row input { flex: none; margin: .125rem 0 0; accent-color: var(--st-semantic-action-primary); }
  :global(.st-chatRequest.compact) .st-chatQuestion__title,
  :global(.st-chatRequest.compact) .st-chatQuestion__input { font-size: .75rem; }
  :global(.st-chatRequest.compact) .st-chatQuestion__meta { font-size: .6875rem; }
  @supports (-webkit-touch-callout: none) {
    @media (pointer: coarse) {
      :global(.st-chatRequest.compact) .st-chatQuestion__input:focus { font-size: 1rem; }
    }
  }

  .st-chatQuestion__input {
    background: var(--st-component-control-background, var(--st-semantic-surface-default));
    border: 1px solid var(--st-semantic-border-subtle);
    border-radius: var(--st-radius-sm, 0.375rem);
    box-sizing: border-box;
    color: var(--st-component-control-text, var(--st-semantic-text-primary));
    font: inherit;
    padding: var(--st-spacing-1, 0.25rem) var(--st-spacing-2, 0.5rem);
    width: 100%;
  }

  .st-chatQuestion__input:focus-visible {
    outline: 2px solid var(--st-component-control-focusRing, var(--st-semantic-border-interactive));
  }

  .st-chatQuestion__error {
    color: var(--st-semantic-feedback-error);
  }
</style>
