<script>
  import { onMount } from "svelte";
  let { attach } = $props();
  let host;
  onMount(() => attach(host));
</script>

<main bind:this={host}></main>
