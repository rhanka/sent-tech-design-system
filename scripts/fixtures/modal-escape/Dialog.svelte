<script>
  import Modal from "../../../packages/components-svelte/src/lib/Modal.svelte";
  import Drawer from "../../../packages/components-svelte/src/lib/Drawer.svelte";
  import OverflowMenu from "../../../packages/components-svelte/src/lib/OverflowMenu.svelte";
  import MenuPopover from "../../../packages/components-svelte/src/lib/MenuPopover.svelte";
  import Popover from "../../../packages/components-svelte/src/lib/Popover.svelte";
  import IconButton from "../../../packages/components-svelte/src/lib/IconButton.svelte";

  const { drawer } = $props();
  const Panel = $derived(drawer ? Drawer : Modal);
  let open = $state(true);
  let menu = $state(false);
  let details = $state(false);
  let anchor = $state(null);
</script>

<Panel {open} title="Review" onclose={() => open = false}>
  <IconButton aria-label="Disabled" href="#wrong" disabled>X</IconButton>
  <IconButton aria-label="Enabled" href="#right" disabled={false}>Y</IconButton>
  <OverflowMenu items={[{ value: "edit", label: "Edit" }]} />
  <button id="options" bind:this={anchor} onclick={() => menu = true}>Options</button>
  <MenuPopover bind:open={menu} trigger={anchor} label="Options">
    <button>Option</button>
  </MenuPopover>
  <Popover bind:open={details} label="Details">
    {#snippet trigger()}<button id="details" onclick={() => details = true}>Details</button>{/snippet}
    <button>Action</button>
  </Popover>
</Panel>
