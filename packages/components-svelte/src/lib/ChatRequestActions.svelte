<script lang="ts">
  import "./phone-actions.css";
  import type { Snippet } from "svelte";

  let {
    class: className, label, busy, children, element = $bindable()
  }: { class: string; label: string; busy?: boolean; children: Snippet; element?: HTMLDivElement } = $props();
</script>

<div class="st-chatRequest__actions st-phone-actions {className}" role="group" aria-label={label} aria-busy={busy} bind:this={element}>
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
</style>
