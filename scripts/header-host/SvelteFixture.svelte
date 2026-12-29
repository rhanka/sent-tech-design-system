<script lang="ts">
  import Header from "../../packages/components-svelte/src/lib/Header.svelte";
  import { links } from "./fixture.js";
  let { options }: { options: { id: string; hidden?: boolean; key?: number; content: string; sticky: boolean; hostMode: "auto" | "preserve" } } = $props();
</script>

{#snippet empty()}{/snippet}
{#snippet brand()}<b class="brand" aria-label="DS">DS</b>{/snippet}
{#snippet navigation()}
  {#each links as label}
    <a href="#section-1">{label}</a>
  {/each}
{/snippet}
{#snippet actions()}
  <input aria-label="Page field" placeholder="Find in guide" />
  <button type="button" data-open-dialog>Settings</button>
{/snippet}

{#if !options.hidden}
{#key options.key}
<Header
  id={options.id}
  title="Field guide"
  logo={brand}
  sticky={options.sticky}
  hostMode={options.hostMode}
  navigation={options.content === "all" ? navigation : undefined}
  actions={options.content === "all" ? actions : options.content === "empty-action" ? empty : undefined}
  account={options.content === "account" ? { name: "Editor" } : undefined}
  onSignIn={options.content === "signin" ? () => {} : undefined}
/>
{/key}
{/if}
