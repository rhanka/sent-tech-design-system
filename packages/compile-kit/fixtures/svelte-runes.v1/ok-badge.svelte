<script>
  import { Badge } from "@sentropic/design-system-svelte";
  let count = $state(0);
</script>

<div><span>Badge</span><Badge tone="info">{count}</Badge></div>
