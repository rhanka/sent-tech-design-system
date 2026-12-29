<script>
  import DecisionDossier from '@sentropic/design-system-svelte/DecisionDossier.svelte'
  import Button from '@sentropic/design-system-svelte/Button.svelte'
  import Plan from './Plan.svelte'
  let { dossier, locale, colorScheme } = $props()
  const fr = $derived(locale === 'fr')
  const components = { Plan }

  function nativeBlock(block) {
    if (!block) return undefined
    const { visuals, ...text } = block
    return {
      ...text,
      visuals: visuals?.map(visual => visual.component === 'Image'
        ? { kind: 'image', id: visual.id, caption: visual.caption, ...visual.data }
        : {
        kind: 'component', id: visual.id, name: 'Plan', caption: visual.caption,
        props: { drawing: { id: visual.id, ...visual.data }, locale },
      }),
    }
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
  const labels = $derived(fr ? {
    copy: 'Copier réponse', reset: 'Tout rétablir', clearChoice: () => 'Effacer choix',
  } : {
    copy: 'Copy the answer', reset: 'Reset choices', clearChoice: () => 'Clear choice',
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

<main>
  <nav aria-label={fr ? 'Apparence' : 'Appearance'}>
    <Button variant="secondary" size="sm" onclick={toggleTheme}>
      {fr ? (dark ? 'Mode clair' : 'Mode sombre') : (dark ? 'Light mode' : 'Dark mode')}
    </Button>
  </nav>
  <DecisionDossier document={native} {locale} {labels} initialChoice="none" {components} {anchorFor} />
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
  main :global(.st-decisionDossier__yaml) {
    min-width: 0;
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }
</style>
