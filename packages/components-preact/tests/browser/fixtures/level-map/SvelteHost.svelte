<script>
  import { LevelMap } from "@sentropic/design-system-svelte";
  let { feed } = $props();
</script>

{#snippet artwork()}
  <svg width="26" height="26" viewBox="0 0 26 26">
    <path d="M4 10 13 3l9 7-9 13Z" fill="none" stroke="currentColor" stroke-width="1.4" />
  </svg>
{/snippet}

{#if $feed}
  <LevelMap {...$feed} rewards={$feed.rewards.map((reward) => ({ ...reward, artwork }))} />
{/if}
