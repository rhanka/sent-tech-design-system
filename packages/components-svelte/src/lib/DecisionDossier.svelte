<script lang="ts" module>
  import {
    type DossierAnswerIntent,
    type DossierDocument,
    type DossierLabels,
    type DossierLocale,
    type DossierStorage,
  } from "@sentropic/diagram-canvas/decision-dossier";
  import type { Component, Snippet } from "svelte";
  import type { HTMLAttributes } from "svelte/elements";
  import type { DossierComponentMap, DossierVisualProps } from "./decision-dossier.js";
  import { BUILT_IN_CHARTS, BUILT_IN_VISUALS } from "./DecisionDossierRegistry.js";

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  type DossierVisualRenderer = Component<DossierVisualProps<any>>;

  export type DecisionDossierProps = Omit<HTMLAttributes<HTMLElement>, "class" | "title"> & {
    /** The dossier. An invalid structure shows the list of its issues instead. */
    document: DossierDocument;
    /**
     * Hides the inputs, the comments and the YAML answer, and marks the options
     * the reader chose. Nothing is saved or emitted.
     */
    readOnly?: boolean;
    /** Show the context visuals before the context text. */
    contextVisualsFirst?: boolean;
    /** Where the draft is kept. Without it the draft lasts as long as the component. */
    storage?: DossierStorage;
    /** Defaults to a key made of the dossier reference and round. */
    storageKey?: string;
    /** `none` (default) starts without a choice; `recommended` preselects the recommended options. */
    initialChoice?: "recommended" | "none";
    /** The reader hands the answer over with the copy or propose button. */
    onAnswer?: (intent: DossierAnswerIntent) => void;
    /** Use the structured answer callback and replace the clipboard controls. */
    proposeLabel?: string;
    /** Host feedback displayed beside the answer, including in read-only mode. */
    answerStatus?: Snippet;
    /** Attributes for a stable host comment target. */
    blockAttributes?: (anchor: string | undefined) => DossierAnchorAttributes | undefined;
    /** Optional host action inside each block. */
    blockAction?: Snippet<[anchor: string | undefined]>;
    /** Renderers by visual kind, added to the built-in ones or replacing them. */
    visuals?: Readonly<Record<string, DossierVisualRenderer>>;
    /** Charts by name, added to `area`, `bar`, `donut`, `line` and `stacked-bar`. */
    charts?: DossierComponentMap;
    /** Live components available to `component` visuals. */
    components?: DossierComponentMap;
    /** Stable IDs for hosts that attach comments to dossier blocks. */
    anchorFor?: (kind: "context" | "question" | "option" | "annex" | "visual", id?: string) => string;
    locale?: DossierLocale;
    labels?: Partial<DossierLabels>;
    /** Level of the title. The sections take the next levels. */
    headingLevel?: 1 | 2 | 3;
    class?: string;
  };

  type DossierAnchorAttributes = {
    "data-anchor-id": string;
    "data-anchor-kind": string;
    "data-anchor-label": string;
  };

</script>

<script lang="ts">
  import {
    createDecisionDossierController,
    dossierLabels,
    dossierOptionLetter,
    validateDossier,
    type DossierBlock,
    type DossierController,
    type DossierDraft,
    type DossierState,
  } from "@sentropic/diagram-canvas/decision-dossier";
  import { tick, untrack } from "svelte";
  import Badge from "./Badge.svelte";
  import Button from "./Button.svelte";
  import DecisionDossierBlock from "./DecisionDossierBlock.svelte";
  import DecisionDossierText from "./DecisionDossierText.svelte";
  import Textarea from "./Textarea.svelte";

  let {
    document: source,
    readOnly = false,
    contextVisualsFirst = false,
    storage,
    storageKey,
    initialChoice,
    onAnswer,
    proposeLabel,
    answerStatus,
    blockAttributes,
    blockAction,
    visuals,
    charts,
    components = {},
    locale = "fr",
    anchorFor,
    labels,
    headingLevel = 1,
    class: className,
    ...rest
  }: DecisionDossierProps = $props();

  const uid = $props.id();
  const text = $derived(dossierLabels(locale, labels));
  const registry = $derived(BUILT_IN_VISUALS.extend(visuals));
  const allCharts = $derived<DossierComponentMap>({ ...BUILT_IN_CHARTS, ...charts });
  const validation = $derived(validateDossier(source, { visualKinds: registry.kinds }));
  // A new document, storage or registry needs a new controller. It takes over what
  // the reader entered, also after a round trip through an invalid document.
  let takeOver: (() => DossierDraft) | undefined;
  const controller = $derived.by<DossierController | undefined>(() => {
    if (!validation.ok) return undefined;
    const next = createDecisionDossierController({
      document: validation.document,
      visualKinds: registry.kinds,
      storage,
      storageKey,
      initialChoice,
      readOnly: untrack(() => readOnly),
      onAnswer: (intent) => onAnswer?.(intent),
      draft: takeOver?.(),
    });
    takeOver = next.draft;
    return next;
  });

  let published = $state.raw<{ from: DossierController; state: DossierState }>();
  const draft = $derived(published && published.from === controller ? published.state : controller?.getState());
  $effect(() => {
    const current = controller;
    if (current === undefined) return;
    const stop = current.subscribe((state) => (published = { from: current, state }));
    return () => {
      stop();
      current.destroy();
    };
  });
  $effect(() => {
    const [current, locked] = [controller, readOnly];
    untrack(() => {
      current?.setReadOnly(locked);
      current?.restore();
    });
  });

  const dossier = $derived(controller?.document);
  const yaml = $derived(draft && controller ? controller.yaml() : "");
  const heading = (depth: number) => `h${Math.min(6, headingLevel + depth)}`;

  /** The button goes away with the choice, so the focus moves back to the options. */
  function clearChoice(event: MouseEvent, questionId: string) {
    const card = (event.currentTarget as HTMLElement).closest("[data-dossier-question]");
    controller?.clearChoice(questionId);
    card?.querySelector<HTMLInputElement>("input[type=radio]")?.focus();
  }

  function proposeAnswer(event: MouseEvent) {
    if (event.isTrusted) controller?.submit();
  }

  let copiedYaml = $state<string>();
  let copyFailed = $state(false);
  let fallback = $state<HTMLElement>();
  async function copyAnswer() {
    const intent = controller?.submit();
    if (intent === undefined) return;
    try {
      await navigator.clipboard.writeText(intent.yaml);
      copyFailed = false;
      copiedYaml = intent.yaml;
    } catch {
      copyFailed = true;
      copiedYaml = undefined;
      await tick();
      const field = fallback?.querySelector("textarea");
      field?.focus();
      field?.select();
    }
  }
</script>

{#snippet block(content: DossierBlock | undefined, visualsFirst = false)}
  <DecisionDossierBlock block={content} {visualsFirst} {registry} labels={text} charts={allCharts} {components} visualAnchor={anchorFor && ((id) => anchorFor?.("visual", id))} {blockAttributes} {blockAction} />
{/snippet}

{#snippet status()}
  {#if draft && dossier}
    {#if draft.unanswered > 0}<Badge tone="warning">{text.unanswered(draft.unanswered)}</Badge>{/if}
    {#if draft.offRecommendation > 0}
      <Badge tone="info">{text.offRecommendation(draft.offRecommendation, dossier.questions.length)}</Badge>
    {:else if draft.unanswered === 0 && dossier.questions.every((question) => question.recommendedOptionId)}
      <Badge tone="success">{text.allRecommended}</Badge>
    {/if}
  {/if}
{/snippet}

<article
  {...rest}
  class={["st-decisionDossier", className]}
  aria-labelledby={`${uid}-title`}
  data-dossier-ref={dossier?.ref}
  data-dossier-read-only={readOnly ? "true" : undefined}
>
  {#if !validation.ok}
    <div class="st-decisionDossier__card" role="alert">
      <svelte:element this={heading(0)} id={`${uid}-title`} class="st-decisionDossier__title">{text.invalid}</svelte:element>
      <ul class="st-decisionDossier__issues">
        {#each validation.issues as issue, index (index)}
          <li>{#if issue.path}<code>{issue.path}</code>{" "}{/if}{issue.message}</li>
        {/each}
      </ul>
    </div>
  {:else if dossier && draft && controller}
    <header class="st-decisionDossier__card st-decisionDossier__band">
      <div class="st-decisionDossier__meta">
        <Badge tone="info">{text.kicker}</Badge>
        <Badge>{text.questionCount(dossier.questions.length)}</Badge>
        <span class="st-decisionDossier__ref">{[dossier.ref, dossier.cursor].filter(Boolean).join(" · ")}</span>
      </div>
      <svelte:element this={heading(0)} id={`${uid}-title`} class="st-decisionDossier__title">{dossier.title}</svelte:element>
      <DecisionDossierText source={dossier.subject} />
    </header>

    {#if dossier.context}
      {@const anchor = anchorFor?.("context")}
      <section class="st-decisionDossier__card" id={anchor} {...blockAttributes?.(anchor)} aria-labelledby={`${uid}-context`}>
        <svelte:element this={heading(1)} id={`${uid}-context`} class="st-decisionDossier__heading">{text.context}</svelte:element>
        {@render block(dossier.context, contextVisualsFirst)}
        {@render blockAction?.(anchor)}
      </section>
    {/if}

    {#each dossier.questions as question, index (question.id)}
      {@const questionId = `${uid}-q${index + 1}`}
      {@const anchor = anchorFor?.("question", question.id)}
      <section class="st-decisionDossier__card" id={anchor} {...blockAttributes?.(anchor)} aria-labelledby={questionId} data-dossier-question={question.id}>
        <div class="st-decisionDossier__meta"><Badge tone="info">{text.question(index + 1)}</Badge></div>
        <svelte:element this={heading(1)} id={questionId} class="st-decisionDossier__heading">{question.question}</svelte:element>
        {@render block(question)}
        {#if question.recommendation}
          <div class="st-decisionDossier__note">
            <Badge tone="success">{text.recommendation}</Badge>
            <DecisionDossierText source={question.recommendation} />
          </div>
        {/if}
        <div
          class="st-decisionDossier__options"
          role={readOnly ? "group" : "radiogroup"}
          aria-labelledby={questionId}
        >
          {#each question.options as option, position (option.id)}
            {@const letter = dossierOptionLetter(position)}
            {@const selected = draft.choices[question.id] === option.id && !(readOnly && draft.preselected.includes(question.id))}
            {@const optionAnchor = anchorFor?.("option", option.id)}
            <div class={["st-decisionDossier__option", selected && "st-decisionDossier__option--selected"]} id={optionAnchor} {...blockAttributes?.(optionAnchor)} data-dossier-option={option.id}>
              <!-- Only the heading is the label: a visual inside a label would lose its own clicks. -->
              <svelte:element this={readOnly ? "div" : "label"} class="st-decisionDossier__optionHead">
                {#if !readOnly}
                  <input
                    type="radio"
                    name={questionId}
                    value={option.id}
                    checked={selected}
                    onchange={() => controller.choose(question.id, option.id)}
                  />
                {/if}
                <span class="st-decisionDossier__optionTitle">
                  <span class="st-decisionDossier__meta">
                    <Badge>{text.option(letter)}</Badge>
                    {#if readOnly && selected}<Badge tone="info">{text.selected}</Badge>{/if}
                    {#if option.id === question.recommendedOptionId}<Badge tone="success">{text.recommended}</Badge>{/if}
                  </span>
                  <strong>{option.label}</strong>
                </span>
              </svelte:element>
              {@render block(option)}
              {#if option.consequence}
                <div class="st-decisionDossier__consequence">
                  <strong>{text.consequence}</strong>
                  <DecisionDossierText source={option.consequence} />
                </div>
              {/if}
              {@render blockAction?.(optionAnchor)}
            </div>
          {/each}
        </div>
        {#if !readOnly && draft.choices[question.id] !== null}
          <div>
            <Button size="sm" variant="secondary" onclick={(event) => clearChoice(event, question.id)}>
              {text.clearChoice(index + 1)}
            </Button>
          </div>
        {/if}
        {#if !readOnly}
          <div class="st-decisionDossier__comment" data-dossier-comment={question.id}>
            <Textarea
              label={text.comment(index + 1)}
              placeholder={text.commentPlaceholder}
              rows={3}
              value={draft.comments[question.id]}
              oninput={(event) => controller.setComment(question.id, event.currentTarget.value)}
            />
          </div>
        {/if}
        {@render blockAction?.(anchor)}
      </section>
    {/each}

    {#if dossier.annexes?.length}
      <section class="st-decisionDossier__card" aria-labelledby={`${uid}-annexes`}>
        <svelte:element this={heading(1)} id={`${uid}-annexes`} class="st-decisionDossier__heading">{text.annexes}</svelte:element>
        {#each dossier.annexes as annex (annex.id)}
          {@const anchor = anchorFor?.("annex", annex.id)}
          <section class="st-decisionDossier__annex" aria-labelledby={`${uid}-annex-${annex.id}`} id={anchor} {...blockAttributes?.(anchor)} data-dossier-annex={annex.id}>
            <svelte:element this={heading(2)} id={`${uid}-annex-${annex.id}`} class="st-decisionDossier__subheading">{annex.title}</svelte:element>
            {@render block(annex)}
            {@render blockAction?.(anchor)}
          </section>
        {/each}
      </section>
    {/if}

    {#if !readOnly}
      <section class="st-decisionDossier__card" aria-labelledby={`${uid}-answer`} data-dossier-answer>
        <div class="st-decisionDossier__comment" data-dossier-comment="">
          <Textarea
            label={text.generalComment}
            placeholder={text.commentPlaceholder}
            rows={3}
            value={draft.generalComment}
            oninput={(event) => controller.setGeneralComment(event.currentTarget.value)}
          />
        </div>
        <div class="st-decisionDossier__answerHead">
          <svelte:element this={heading(1)} id={`${uid}-answer`} class="st-decisionDossier__heading">{text.answer}</svelte:element>
          <div class="st-decisionDossier__meta">
            {@render status()}
            {#if draft.offRecommendation > 0}
              <Button size="sm" variant="secondary" onclick={() => controller.resetToRecommended()}>{text.reset}</Button>
            {/if}
            {#if proposeLabel}
              <Button onclick={proposeAnswer}>{proposeLabel}</Button>
            {:else}
              <Button onclick={copyAnswer}>{text.copy}</Button>
            {/if}
          </div>
        </div>
        {#if draft.storageStatus === "failed"}<p class="st-decisionDossier__hint" role="alert">{text.storageFailed}</p>{/if}
        {@render answerStatus?.()}
        {#if !proposeLabel}
          <p class="st-decisionDossier__hint">{text.answerHint}</p>
          <p class="st-decisionDossier__hint" role="status">{copyFailed ? text.copyFailed : copiedYaml === yaml ? text.copied : ""}</p>
          {#if copyFailed}
            <div class="st-decisionDossier__comment" bind:this={fallback}>
              <Textarea class="st-decisionDossier__yamlField" label={text.answerText} rows={12} readonly value={yaml} />
            </div>
          {:else}
            <!-- svelte-ignore a11y_no_noninteractive_tabindex (keyboard users must be able to scroll it) -->
            <pre class="st-decisionDossier__yaml" role="region" tabindex="0" aria-label={text.answerText}>{yaml}</pre>
          {/if}
        {/if}
      </section>
    {:else if answerStatus}
      <section class="st-decisionDossier__card" aria-labelledby={`${uid}-answer`} data-dossier-answer>
        <svelte:element this={heading(1)} id={`${uid}-answer`} class="st-decisionDossier__heading">{text.answer}</svelte:element>
        {@render answerStatus()}
      </section>
    {/if}
  {/if}
</article>

<style>
  .st-decisionDossier {
    color: var(--st-semantic-text-primary);
    display: grid;
    gap: 1.25rem;
    grid-template-columns: minmax(0, 1fr);
    margin-inline: auto;
    max-width: 75rem;
    width: 100%;
  }

  .st-decisionDossier__card {
    background: var(--st-component-card-background, var(--st-semantic-surface-raised));
    border: 1px solid var(--st-component-card-border, var(--st-semantic-border-subtle));
    display: grid;
    gap: 1rem;
    grid-template-columns: minmax(0, 1fr);
    padding: clamp(0.875rem, 2.5vw, 1.5rem);
  }

  .st-decisionDossier__band {
    gap: 0.625rem;
  }

  .st-decisionDossier__meta {
    align-items: center;
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem;
  }

  .st-decisionDossier__ref {
    color: var(--st-semantic-text-secondary);
    font-family: var(--st-font-mono, ui-monospace, monospace);
    font-size: 0.78rem;
    overflow-wrap: anywhere;
  }

  .st-decisionDossier__title,
  .st-decisionDossier__heading,
  .st-decisionDossier__subheading {
    color: var(--st-semantic-text-primary);
    font-weight: 700;
    line-height: 1.3;
    margin: 0;
    overflow-wrap: anywhere;
    text-wrap: balance;
  }

  .st-decisionDossier__title {
    font-size: clamp(1.375rem, 2.4vw, 1.75rem);
    line-height: 1.2;
  }

  .st-decisionDossier__heading {
    font-size: clamp(1.125rem, 1.8vw, 1.375rem);
  }

  .st-decisionDossier__subheading {
    font-size: 1.0625rem;
  }

  .st-decisionDossier__note {
    align-items: baseline;
    background: var(--st-semantic-surface-subtle);
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem 0.75rem;
    padding: 0.75rem 0.875rem;
  }

  .st-decisionDossier__options {
    display: grid;
    gap: 1rem;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 19rem), 1fr));
  }

  .st-decisionDossier__option {
    align-content: start;
    border: 1px solid var(--st-component-card-border, var(--st-semantic-border-subtle));
    display: grid;
    gap: 0.75rem;
    grid-template-columns: minmax(0, 1fr);
    padding: 0.875rem;
  }

  .st-decisionDossier__option--selected {
    border-color: var(--st-semantic-action-primary);
    box-shadow: 0 0 0 1px var(--st-semantic-action-primary);
  }

  .st-decisionDossier__optionHead {
    align-items: flex-start;
    display: flex;
    gap: 0.625rem;
  }

  label.st-decisionDossier__optionHead {
    cursor: pointer;
  }

  .st-decisionDossier__optionHead input {
    accent-color: var(--st-semantic-action-primary);
    flex: none;
    height: 1.125rem;
    margin: 0.125rem 0 0;
    width: 1.125rem;
  }

  .st-decisionDossier__optionHead input:focus-visible {
    outline: 2px solid var(--st-semantic-border-interactive);
    outline-offset: 2px;
  }

  .st-decisionDossier__optionTitle {
    display: grid;
    gap: 0.375rem;
    line-height: 1.35;
    min-width: 0;
    overflow-wrap: anywhere;
  }

  .st-decisionDossier__consequence {
    background: var(--st-semantic-surface-subtle);
    display: grid;
    font-size: 0.875rem;
    gap: 0.25rem;
    padding: 0.625rem 0.75rem;
  }

  .st-decisionDossier__annex {
    display: grid;
    gap: 0.75rem;
    grid-template-columns: minmax(0, 1fr);
  }

  .st-decisionDossier__comment {
    --st-component-field-maxWidth: none;
  }

  /* Without a host reset, padding would push the full-width fields out of the card. */
  .st-decisionDossier__comment :global(textarea) {
    box-sizing: border-box;
  }

  .st-decisionDossier__answerHead {
    align-items: center;
    display: flex;
    flex-wrap: wrap;
    gap: 0.75rem;
    justify-content: space-between;
  }

  .st-decisionDossier__hint {
    color: var(--st-semantic-text-secondary);
    font-size: 0.875rem;
    margin: 0;
  }

  .st-decisionDossier__hint:empty {
    display: none;
  }

  .st-decisionDossier__yaml {
    background: var(--st-semantic-surface-subtle);
    border: 1px solid var(--st-semantic-border-subtle);
    color: var(--st-semantic-text-primary);
    font-family: var(--st-font-mono, ui-monospace, monospace);
    font-size: 0.8125rem;
    line-height: 1.55;
    margin: 0;
    max-height: 36rem;
    overflow: auto;
    padding: 0.875rem 1rem;
    white-space: pre;
  }

  .st-decisionDossier__yaml:focus-visible {
    outline: 2px solid var(--st-semantic-border-interactive);
    outline-offset: 2px;
  }

  .st-decisionDossier__comment :global(.st-decisionDossier__yamlField textarea) {
    font-family: var(--st-font-mono, ui-monospace, monospace);
    font-size: 0.8125rem;
  }

  .st-decisionDossier__issues {
    margin: 0;
    overflow-wrap: anywhere;
    padding-inline-start: 1.25rem;
  }
</style>
