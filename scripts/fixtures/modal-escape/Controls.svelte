<script>
  import AppHeader from "../../../packages/components-svelte/src/lib/AppHeader.svelte";
  import IdentityMenu from "../../../packages/components-svelte/src/lib/IdentityMenu.svelte";
  import IconButton from "../../../packages/components-svelte/src/lib/IconButton.svelte";
  import Drawer from "../../../packages/components-svelte/src/lib/Drawer.svelte";

  const user = { displayName: "Sam" };
  let menuOpen = $state(false);
  let open = $state(false);
</script>

<AppHeader compact {menuOpen} onMenuToggle={() => menuOpen = !menuOpen}>
  {#snippet nav()}Desktop nav{/snippet}
  {#snippet actions()}Desktop actions{/snippet}
  {#snippet drawer()}Pages{/snippet}
</AppHeader>
<IdentityMenu {user} isAuthenticated variant="accordion" />
<IdentityMenu {user} isAuthenticated variant="accordion" siteBar />
<IconButton href="#file" aria-label="Save" id="save" target="_blank" rel="noreferrer" download="file.txt">Y</IconButton>
<button id="open" onclick={() => open = true}>Tools</button>
<Drawer bind:open title="Tools" />
