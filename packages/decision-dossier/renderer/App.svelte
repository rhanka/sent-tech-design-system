<script>
  import DecisionDossier from '@sentropic/design-system-svelte/DecisionDossier.svelte'
  import Button from '@sentropic/design-system-svelte/Button.svelte'
  import Badge from '@sentropic/design-system-svelte/Badge.svelte'
  import { byteLength, listBlocks, proposalLimit } from '../host.mjs'
  import Plan from './Plan.svelte'
  let { dossier, locale, colorScheme, readOnly = false } = $props()
  const fr = $derived(locale === 'fr')
  const components = { Plan }

  function nativeVisual(visual) {
    if (visual.kind === 'diagram') return visual
    const { component, id, caption, data } = visual
    if (component === 'Image') return { kind: 'image', id, caption, ...data }
    return {
      kind: 'component', id, name: 'Plan', caption,
      props: { drawing: { id, ...data }, locale },
    }
  }

  function nativeBlock(block) {
    if (!block) return undefined
    const { visuals, ...text } = block
    return { ...text, visuals: visuals?.map(nativeVisual) }
  }

  const native = $derived({
    ...dossier,
    context: nativeBlock(dossier.context),
    questions: dossier.questions.map(question => ({
      ...nativeBlock(question), options: question.options.map(nativeBlock),
    })),
    annexes: dossier.annexes?.map(nativeBlock),
  })

  const anchorFor = (kind, id) => 'dossier-block-' + (kind === 'context' ? dossier.context.id : id)
  const anchors = $derived(new Map(listBlocks(dossier, locale).map(block => [
    'dossier-block-' + block.id, block,
  ])))
  function blockAttributes(anchor) {
    const block = anchors.get(anchor)
    return block && { 'data-anchor-id': block.id, 'data-anchor-kind': block.kind, 'data-anchor-label': block.label }
  }

  const stateLabels = {
    sent: ['Saved', 'Envoyé', ['nobody', 'quiet', 'stopped', 'expired']],
    transmitted: ['Delivered', 'Transmis', ['late', 'expired']],
    taken: ['In progress', 'En cours', ['silent', 'changed']],
    answered: ['Answered', 'Répondu', []],
    closed: ['Closed', 'Fermé', []],
  }
  const markLabels = {
    nobody: ['No session is listening', 'Aucune session à l’écoute'],
    quiet: ['Session paused', 'Session en pause'],
    stopped: ['Delivery stopped', 'Transmission arrêtée'],
    expired: ['Delivery window expired', 'Délai de transmission dépassé'],
    late: ['Awaiting acknowledgement', 'En attente de prise en charge'],
    silent: ['No recent update', 'Sans nouvelles récentes'],
    changed: ['Revision awaiting review', 'Modification à consulter'],
  }
  const stateText = (dictionary, code) => Object.hasOwn(dictionary, code) ? dictionary[code][fr ? 1 : 0] : undefined
  const root = document.documentElement
  let hosted = $state(root.hasAttribute('data-dossier-hosted'))
  let hostState = $state()
  let proposalProblem = $state()
  $effect(() => {
    const observer = new MutationObserver(() => {
      hosted = root.hasAttribute('data-dossier-hosted')
      if (!hosted) {
        hostState = undefined
        proposalProblem = undefined
      }
    })
    observer.observe(root, { attributes: true, attributeFilter: ['data-dossier-hosted'] })
    const receive = event => {
      if (root.hasAttribute('data-dossier-hosted')) hostState = event.detail
    }
    document.addEventListener('st-dossier-state', receive)
    return () => {
      observer.disconnect()
      document.removeEventListener('st-dossier-state', receive)
    }
  })
  const marks = $derived(hostState && Object.hasOwn(stateLabels, hostState.state)
    ? stateLabels[hostState.state][2].filter(mark => hostState.marks.includes(mark))
    : [])

  function intent(name, target, context) {
    document.getElementById('dossier').dispatchEvent(new CustomEvent('st-intent', {
      detail: { event: 'intent', name, target, context }, bubbles: true, composed: true,
    }))
  }
  function propose({ answer }) {
    if (!hosted || readOnly) return
    const context = {
      ref: answer.ref,
      answers: answer.questions.map(({ questionId, optionId, comment }) =>
        ({ question: questionId, option: optionId, note: comment })),
      note: answer.generalComment,
    }
    if (!context.answers.some(answer => answer.option !== null)) {
      proposalProblem = 'choice-required'
    } else if (byteLength(JSON.stringify({ type: 'propose', ...context })) > proposalLimit) {
      proposalProblem = 'too-long'
    } else {
      proposalProblem = undefined
      intent('propose', 'root', context)
    }
  }
  const labels = $derived({
    ...(fr
      ? { copy: 'Copier réponse', reset: 'Tout rétablir', clearChoice: () => 'Effacer choix' }
      : { copy: 'Copy the answer', reset: 'Reset choices', clearChoice: () => 'Clear choice' }),
    ...(hosted && (fr
      ? { answer: 'Réponse', commentPlaceholder: 'Note jointe à la réponse' }
      : { answer: 'Answer', commentPlaceholder: 'Note included with the answer' })),
  })

  let explicitMode = $state()
  const preference = matchMedia('(prefers-color-scheme: dark)')
  let systemDark = $state(preference.matches)
  $effect(() => {
    const update = event => { systemDark = event.matches }
    preference.addEventListener('change', update)
    return () => preference.removeEventListener('change', update)
  })
  const dark = $derived((explicitMode ?? colorScheme) === 'system' ? systemDark : (explicitMode ?? colorScheme) === 'dark')

  function toggleTheme() {
    explicitMode = dark ? 'light' : 'dark'
    document.documentElement.dataset.colorMode = explicitMode
  }
</script>

{#snippet blockAction(anchor)}
  {@const block = anchors.get(anchor)}
  {#if hosted && !readOnly && block}
    <div>
      <Button size="sm" variant="secondary" aria-label={`${fr ? 'Commenter' : 'Comment on'} ${block.label}`}
        onclick={event => { if (event.isTrusted) intent('comment', block.id, { block: block.id }) }}>
        {fr ? 'Commenter' : 'Comment'}
      </Button>
    </div>
  {/if}
{/snippet}

{#snippet answerStatus()}
  {#if proposalProblem === 'choice-required'}
    <p role="alert">{fr ? 'Choisissez au moins une option pour proposer la réponse.' : 'Choose at least one option to propose the answer.'}</p>
  {:else if proposalProblem === 'too-long'}
    <p role="alert">{fr ? 'Raccourcissez les notes pour proposer la réponse.' : 'Shorten your notes to propose the answer.'}</p>
  {/if}
  <div class="answer-status" role="status">
    {#if hostState}
      <Badge>{stateText(stateLabels, hostState.state) ?? (fr ? 'État indisponible' : 'Status unavailable')}</Badge>
      {#each marks as mark (mark)}<span>{stateText(markLabels, mark)}</span>{/each}
    {/if}
  </div>
{/snippet}

<main>
  <nav aria-label={fr ? 'Apparence' : 'Appearance'}>
    <Button variant="secondary" size="sm" onclick={toggleTheme}>
      {fr ? (dark ? 'Mode clair' : 'Mode sombre') : (dark ? 'Light mode' : 'Dark mode')}
    </Button>
  </nav>
  <DecisionDossier document={native} {locale} {labels} initialChoice="none" {components} {anchorFor}
    {blockAttributes} {blockAction} {readOnly} onAnswer={propose}
    proposeLabel={hosted ? (fr ? 'Proposer' : 'Propose') : undefined}
    answerStatus={hosted ? answerStatus : undefined} />
</main>

<style>
  :global(html) {
    background: var(--st-semantic-surface-default);
  }
  main {
    max-width: 70rem;
    margin-inline: auto;
    padding: clamp(0.75rem, 3vw, 2rem);
  }
  nav {
    display: flex;
    justify-content: flex-end;
    margin-block-end: 0.75rem;
  }
  .answer-status {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 0.5rem;
  }
  .answer-status:empty {
    display: none;
  }
  main :global(.st-decisionDossier__yaml) {
    min-width: 0;
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }
</style>
