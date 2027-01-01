<script lang="ts">
  import type { StudioProps } from "@sentropic/graph/studio";
  import Root from "./Root.svelte";
  let props: StudioProps = $props();
</script>

{#key props.dataset.id}
  <Root {...props} part="ReconciliationView" />
{/key}
