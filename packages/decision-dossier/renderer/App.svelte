<script>
  import DecisionDossier from '@sentropic/design-system-svelte/DecisionDossier.svelte'
  import Button from '@sentropic/design-system-svelte/Button.svelte'
  import Icon from '@sentropic/design-system-svelte/Icon.svelte'
  import IconButton from '@sentropic/design-system-svelte/IconButton.svelte'
  import Tooltip from '@sentropic/design-system-svelte/Tooltip.svelte'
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
  const ownField = (record, key) => record && typeof record === 'object' && Object.hasOwn(record, key) ? record[key] : undefined

  function parseDraft(raw) {
    if (typeof raw !== 'string') return { ok: raw === null, locked: false, data: undefined }
    try {
      const parsed = JSON.parse(raw)
      if (!parsed || typeof parsed !== 'object') return { ok: false, locked: false, data: undefined }
      if (parsed.version === 1) return { ok: true, locked: false, data: parsed }
      return { ok: false, locked: typeof parsed.version === 'number' && parsed.version > 1, data: undefined }
    } catch {
      return { ok: false, locked: false, data: undefined }
    }
  }

  function draftSnapshot(data) {
    const choices = {}
    const comments = {}
    for (const question of contractDocument.questions) {
      const choice = ownField(data?.choices, question.id)
      choices[question.id] = question.options.some(option => option.id === choice) ? choice : null
      const comment = ownField(data?.comments, question.id)
      comments[question.id] = typeof comment === 'string' ? comment : ''
    }
    const generalComment = ownField(data, 'generalComment')
    return JSON.stringify({ choices, comments, generalComment: typeof generalComment === 'string' ? generalComment : '' })
  }

  function domSnapshot() {
    const root = document.getElementById('dossier')
    if (!root) return draftSnapshot(undefined)
    const choices = {}
    const comments = {}
    for (const question of contractDocument.questions) {
      const checked = root.querySelector(`[data-dossier-question="${CSS.escape(question.id)}"] input[type=radio]:checked`)
      choices[question.id] = checked && question.options.some(option => option.id === checked.value) ? checked.value : null
      const field = root.querySelector(`[data-dossier-comment="${CSS.escape(question.id)}"] textarea`)
      comments[question.id] = field?.value ?? ''
    }
    const generalComment = root.querySelector('[data-dossier-comment=""] textarea')?.value ?? ''
    return JSON.stringify({ choices, comments, generalComment })
  }

  let savedSnapshot
  let currentSnapshot
  let storageFailed = false
  let storageLocked = false

  function preventUnload(event) {
    if (readOnly || !storageFailed) return
    const baseline = savedSnapshot ?? draftSnapshot(undefined)
    const active = storageLocked ? domSnapshot() : (currentSnapshot ?? baseline)
    if (active === baseline) return
    event.preventDefault()
    event.returnValue = ''
  }

  function syncBeforeUnload() {
    if (typeof window === 'undefined') return
    const baseline = savedSnapshot ?? draftSnapshot(undefined)
    const watch = !readOnly && storageFailed && (storageLocked || (currentSnapshot ?? baseline) !== baseline)
    if (watch) window.addEventListener('beforeunload', preventUnload)
    else window.removeEventListener('beforeunload', preventUnload)
  }

  const storage = {
    load(key) {
      try {
        const raw = browserStorage.load(key)
        const parsed = parseDraft(raw)
        savedSnapshot = draftSnapshot(parsed.data)
        currentSnapshot = savedSnapshot
        storageFailed = !parsed.ok
        storageLocked = parsed.locked
        syncBeforeUnload()
        return raw
      } catch (error) {
        savedSnapshot = draftSnapshot(undefined)
        currentSnapshot = savedSnapshot
        storageFailed = true
        storageLocked = false
        syncBeforeUnload()
        throw error
      }
    },
    save(key, value) {
      if (readOnly) return
      currentSnapshot = draftSnapshot(parseDraft(value).data)
      try {
        browserStorage.save(key, value)
        savedSnapshot = currentSnapshot
        storageFailed = false
        syncBeforeUnload()
      } catch (error) {
        storageFailed = true
        syncBeforeUnload()
        throw error
      }
    },
  }

  $effect(() => {
    syncBeforeUnload()
    return () => window.removeEventListener('beforeunload', preventUnload)
  })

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
    {blockAttributes} {blockAction} {readOnly} onAnswer={propose}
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
