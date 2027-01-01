<script lang="ts">
  import { MousePointer2, Highlighter, Lasso, SquareDashed } from '../lucide/index.js';
  import { MediaQuery } from 'svelte/reactivity';
  import { useLocale } from './locale.js';
  import { limitedLabel, type Tool } from '@sentropic/design-system-review-core/selection';

  let { tool, armed, change, invalid, drafting, limited, loading = false, pageLabel, onPage }: {
    pageLabel?: string;
    onPage?: () => void;
    loading?: boolean;
    limited: boolean;
    /** The tool the frame has acknowledged, absent until it answers. */
    armed?: Tool;
    tool?: Tool; change: (tool: Tool) => void; invalid: boolean; drafting: boolean;
  } = $props();
  const { translate } = useLocale();
  const tools = $derived([
    ['block', MousePointer2, $translate('Bloc','Block')],
    ['text', Highlighter, $translate('Texte','Text')],
    ['lasso', Lasso, $translate('Cercler','Lasso')],
    ['rect', SquareDashed, $translate('Rectangle','Rectangle')],
  ] as const);
  const mobile = new MediaQuery('(max-width:47.999rem)');
  const hint = $derived(loading ? $translate(
    'La sélection se charge. Tu peux commenter la page entière.',
    'Selection is loading. You can comment on the whole page.') :
    !tool ? $translate(
    'La sélection est indisponible. Les nouveaux commentaires portent sur la page entière.',
    'Selection is unavailable. New comments apply to the whole page.') :
    invalid ? $translate('Sélectionne une zone plus précise.','Select a smaller area.') :
    limited ? limitedLabel($translate) :
    drafting ? $translate('Mode commentaire','Comment mode') :
    tool === 'block' && mobile.current ? $translate('Touche un bloc à commenter.','Tap a block to comment on.') :
    tool === 'block' ? $translate('Clique sur un bloc ou sélectionne du texte.','Click a block or select text.') :
    tool === 'text' ? $translate('Sélectionne un passage à commenter.','Select a passage to comment on.') :
    $translate('Trace une zone. Échap pour annuler.','Draw an area. Escape to cancel.'));
</script>

<div class="review-tools" data-armed={armed} role="group" aria-label={$translate('Outils de commentaire','Comment tools')}>
  {#each tools as [kind, Icon, label]}
    <button disabled={drafting || !tool} aria-pressed={tool === kind} onclick={() => change(kind)}><Icon size={15}/>{label}</button>
  {/each}
  <span role="status" class:review-announcement={!tool}>{hint}{#if invalid && !drafting && onPage}
    <span class="review-announcement">{pageLabel}</span>{/if}</span>
  {#if invalid && !drafting && onPage}
    <button class="whole-page" onclick={onPage}>{pageLabel}</button>
  {/if}
</div>
