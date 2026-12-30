<script lang="ts">
  import type { Snippet } from "svelte";

  let {
    class: className, label, busy, children, element = $bindable()
  }: { class: string; label: string; busy?: boolean; children: Snippet; element?: HTMLDivElement } = $props();
</script>

<div class="st-chatRequest__actions {className}" role="group" aria-label={label} aria-busy={busy} bind:this={element}>
  {@render children()}
</div>

<style>
  .st-chatRequest__actions { display: flex; flex-wrap: wrap; gap: var(--st-spacing-2, .5rem); }
  @container chat-request (min-width: 32rem) {
    .st-chatRequest__actions { justify-content: center; }
  }

  :global(.st-chatRequest.centered) .st-chatRequest__actions {
    justify-content: center;
  }

  @media (width < 600px) {
    .st-chatRequest__actions:has(> :global(button:only-child)),
    .st-chatRequest__actions:has(> :global(button:nth-child(2):last-child)) {
      direction: ltr;
      flex-wrap: nowrap;
    }

    .st-chatRequest__actions > :global(button:only-child),
    .st-chatRequest__actions:has(> :global(button:nth-child(2):last-child)) > :global(button) {
      box-sizing: border-box;
      flex: 1 1 0;
      height: 48px;
      min-height: 44px;
      max-height: 48px;
      min-width: 0;
      padding: 0 var(--st-spacing-2, 0.5rem);
      white-space: normal;
    }
  }
</style>
