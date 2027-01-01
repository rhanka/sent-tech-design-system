<script>
  import DecisionDossier from '@sentropic/design-system-svelte/DecisionDossier.svelte'
  import Button from '@sentropic/design-system-svelte/Button.svelte'
  import Icon from '@sentropic/design-system-svelte/Icon.svelte'
  import IconButton from '@sentropic/design-system-svelte/IconButton.svelte'
  import Tooltip from '@sentropic/design-system-svelte/Tooltip.svelte'
  import { hashContent } from '@sentropic/diagram-core'
  import { Moon, Sun } from '../../components-svelte/src/lib/lucide/index.js'
  import { browserDossierStorage } from '../../components-svelte/src/lib/decision-dossier.ts'
  import Badge from '@sentropic/design-system-svelte/Badge.svelte'
  import { byteLength, listBlocks, proposalLimit } from '../host.mjs'
  import { hasHiddenCharacters } from '../declaration.mjs'
  import { markLabels, notSentLabels, refusalLabels, stateLabels, stateMarks } from './decision-labels.js'
  import { setContext } from 'svelte'
  import DrawingIsland from './DrawingIsland.svelte'
  let { dossier: contractDocument, locale, readOnly = false, figures } = $props()
  const fr = $derived(locale === 'fr')
  setContext('dossier-figures', () => figures)
  const components = { DrawingIsland }
  const visuals = { diagram: DrawingIsland }
  const browserStorage = browserDossierStorage()
  const own = (record, key) => record && typeof record === 'object' && Object.hasOwn(record, key) ? record[key] : undefined
  const digests = $derived(Object.fromEntries(contractDocument.questions.map(q => [
    q.id,
    hashContent(JSON.stringify([
      q.question, q.shortTitle, q.body, q.recommendation, q.recommendedOptionId,
      q.options.map(o => [o.id, o.label, o.body, o.consequence]),
    ])),
  ])))

  function parseDraft(raw) {
    if (raw === null) return { ok: true, locked: false }
    if (typeof raw !== 'string') return { ok: false, locked: false }
    try {
      const data = JSON.parse(raw)
      if (data && typeof data === 'object') {
        if (data.version === 1) return { ok: true, locked: false, data }
        return { ok: false, locked: typeof data.version === 'number' && data.version > 1 }
      }
    } catch {}
    return { ok: false, locked: false }
  }

  function draftFields(data, checkDigest) {
    const choices = {}
    const comments = {}
    for (const question of contractDocument.questions) {
      const choice = own(data?.choices, question.id)
      const valid = (!checkDigest || own(data?.digests, question.id) === digests[question.id]) &&
        question.options.some(option => option.id === choice)
      choices[question.id] = valid ? choice : null
      const comment = own(data?.comments, question.id)
      comments[question.id] = typeof comment === 'string' ? comment : ''
    }
    const general = own(data, 'generalComment')
    return { choices, comments, generalComment: typeof general === 'string' ? general : '' }
  }

  function domFields() {
    const root = document.getElementById('dossier')
    if (!root) return draftFields(undefined, false)
    const choices = Object.fromEntries(Array.from(root.querySelectorAll('[data-dossier-question]'), node => [
      node.dataset.dossierQuestion,
      node.querySelector('input[type=radio]:checked')?.value ?? null,
    ]))
    const notes = new Map(Array.from(root.querySelectorAll('[data-dossier-comment]'), node => [
      node.dataset.dossierComment,
      node.querySelector('textarea')?.value ?? '',
    ]))
    return draftFields({ choices, comments: Object.fromEntries(notes), generalComment: notes.get('') ?? '' }, false)
  }

  function mergeFields(stored, previous, next) {
    const choices = {}
    const comments = {}
    for (const { id } of contractDocument.questions) {
      const choice = next.choices[id] !== previous.choices[id] ? next.choices[id] : stored.choices[id]
      if (choice !== null) choices[id] = choice
      comments[id] = next.comments[id] !== previous.comments[id] ? next.comments[id] : stored.comments[id]
    }
    const generalComment = next.generalComment !== previous.generalComment ? next.generalComment : stored.generalComment
    return { choices, comments, generalComment }
  }

  let base
  let current
  let storageFailed = false
  let storageLocked = false
  const emptyFields = () => draftFields(undefined, false)
  const dirty = fields => JSON.stringify(fields ?? base ?? emptyFields()) !== JSON.stringify(base ?? emptyFields())

  function preventUnload(event) {
    if (readOnly || !storageFailed || !dirty(storageLocked ? domFields() : current)) return
    event.preventDefault()
    event.returnValue = ''
  }

  function syncBeforeUnload() {
    if (typeof window === 'undefined') return
    const watch = !readOnly && storageFailed && (storageLocked || dirty(current))
    if (watch) window.addEventListener('beforeunload', preventUnload)
    else window.removeEventListener('beforeunload', preventUnload)
  }

  const storage = {
    load(key) {
      base = current = emptyFields()
      storageFailed = true
      storageLocked = false
      try {
        const raw = browserStorage.load(key)
        const parsed = parseDraft(raw)
        base = current = draftFields(parsed.data, true)
        storageFailed = !parsed.ok
        storageLocked = parsed.locked
        return parsed.data ? JSON.stringify({ version: 1, ...base }) : raw
      } finally {
        syncBeforeUnload()
      }
    },
    save(key, value) {
      if (readOnly) return
      current = draftFields(JSON.parse(value), false)
      storageFailed = true
      try {
        const existing = parseDraft(browserStorage.load(key))
        if (existing.locked) {
          storageLocked = true
          throw new Error('Locked draft')
        }
        const merged = mergeFields(draftFields(existing.data, true), base ?? emptyFields(), current)
        browserStorage.save(key, JSON.stringify({ version: 1, ...merged, digests }))
        base = current
        storageFailed = false
      } finally {
        syncBeforeUnload()
      }
    },
  }

  $effect(() => () => window.removeEventListener('beforeunload', preventUnload))

  function nativeVisual(visual) {
    if (visual.kind === 'diagram') return visual
    const { component, id, caption, data } = visual
    if (component === 'Image') return { kind: 'image', id, caption, ...data }
    return {
      kind: 'component', id, name: 'DrawingIsland', caption,
      props: { id },
    }
  }

  function nativeBlock(block) {
    if (!block) return undefined
    const { visuals, askAgain, ...text } = block
    return { ...text, visuals: visuals?.map(nativeVisual) }
  }

  const nativeDocument = $derived.by(() => {
    const { round, context, questions, annexes, ...document } = contractDocument
    return {
      ...document,
      cursor: round,
      context: nativeBlock(context),
      questions: questions.map(question => ({
        ...nativeBlock(question), options: question.options.map(nativeBlock),
      })),
      annexes: annexes?.map(nativeBlock),
    }
  })

  const anchorFor = (kind, id) => 'dossier-block-' + (kind === 'context' ? contractDocument.context.id : id)
  const anchors = $derived(new Map(listBlocks(contractDocument, locale).map(block => [
    'dossier-block-' + block.id, block,
  ])))
  function blockAttributes(anchor) {
    const block = anchors.get(anchor)
    return block && { 'data-anchor-id': block.id, 'data-anchor-kind': block.kind, 'data-anchor-label': block.label }
  }

  const stateText = (dictionary, code) => Object.hasOwn(dictionary, code) ? dictionary[code][fr ? 1 : 0] : undefined
  let hosted = $state(false)
  let hostState = $state()
  let proposalProblem = $state()
  $effect(() => {
    const root = document.documentElement
    hosted = root.hasAttribute('data-dossier-hosted')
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
    const relayRefusal = event => {
      if (root.hasAttribute('data-dossier-hosted')) proposalProblem = event.detail
    }
    document.addEventListener('st-dossier-state', receive)
    document.addEventListener('st-dossier-relay-refusal', relayRefusal)
    if (hosted) document.dispatchEvent(new Event('st-dossier-state-request'))
    return () => {
      observer.disconnect()
      document.removeEventListener('st-dossier-state', receive)
      document.removeEventListener('st-dossier-relay-refusal', relayRefusal)
    }
  })
  const marks = $derived(hostState && Object.hasOwn(stateMarks, hostState.state)
    ? stateMarks[hostState.state].filter(mark => hostState.marks.includes(mark))
    : [])
  const reason = $derived(hostState?.state === 'refused' ? stateText(refusalLabels, hostState.reason) :
    hostState?.state === 'not_sent' ? stateText(notSentLabels, hostState.reason) : undefined)

  function intent(name, target, context) {
    document.getElementById('dossier').dispatchEvent(new CustomEvent('st-intent', {
      detail: { event: 'intent', name, target, context }, bubbles: true, composed: true,
    }))
  }
  function propose({ answer }) {
    if (!hosted || readOnly) return
    const context = {
      ref: answer.ref,
      round: contractDocument.round,
      answers: answer.questions.map(({ questionId, optionId, comment, preselected }) =>
        ({ question: questionId, option: preselected ? null : optionId, note: comment })),
      note: answer.generalComment,
    }
    if (byteLength(JSON.stringify({ type: 'propose', ...context })) > proposalLimit) {
      proposalProblem = 'too_large'
    } else if (hasHiddenCharacters(context.note) || context.answers.some(answer => hasHiddenCharacters(answer.note))) {
      proposalProblem = 'hidden_characters'
    } else if (!context.answers.some(answer => answer.option !== null)) {
      proposalProblem = 'nothing_chosen'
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

  function toggleTheme(event, mode) {
    const root = document.documentElement
    const nav = event.currentTarget.closest('nav')
    root.dataset.colorMode = mode
    nav.querySelector('.theme-' + mode + ' button').focus({ preventScroll: true })
  }
</script>

{#snippet themeButton(current, next, label, glyph)}
  <Tooltip class={'theme-' + current} content={label} placement="bottom">
    <IconButton variant="secondary" aria-label={label} onclick={event => toggleTheme(event, next)}>
      <Icon {glyph} />
    </IconButton>
  </Tooltip>
{/snippet}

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
  {#if proposalProblem}
    <p role="alert">{stateText(notSentLabels, proposalProblem)}</p>
  {/if}
  <div class="answer-status" role="status">
    {#if hostState}
      <Badge>{stateText(stateLabels, hostState.state) ?? (fr ? 'État indisponible' : 'Status unavailable')}</Badge>
      {#if reason}<span>{reason}</span>{/if}
      {#each marks as mark (mark)}<span>{stateText(markLabels, mark)}</span>{/each}
    {/if}
  </div>
{/snippet}

<main>
  <nav aria-label={fr ? 'Apparence' : 'Appearance'}>
    {@render themeButton('light', 'dark', fr ? 'Mode sombre' : 'Dark mode', Moon)}
    {@render themeButton('dark', 'light', fr ? 'Mode clair' : 'Light mode', Sun)}
  </nav>
  <DecisionDossier document={nativeDocument} {locale} {labels} {storage} initialChoice="none" {components} {visuals} {anchorFor}
    {blockAttributes} {blockAction} {readOnly} contextVisualsFirst onAnswer={propose}
    proposeLabel={hosted ? (fr ? 'Proposer' : 'Propose') : undefined}
    answerStatus={hosted ? answerStatus : undefined} />
</main>

<style>
  :global(html) {
    background: var(--st-semantic-surface-default);
  }
  main {
    box-sizing: border-box;
    overflow-wrap: anywhere;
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
