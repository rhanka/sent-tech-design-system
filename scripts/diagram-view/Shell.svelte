<script>
  import { DiagramView } from "../../packages/components-svelte/src/lib/diagram-view/index.ts";
  const { initial } = $props();
  let props = $state.raw(initial);
  export function show(next) { props = next; }
</script>
<DiagramView {...props} />
