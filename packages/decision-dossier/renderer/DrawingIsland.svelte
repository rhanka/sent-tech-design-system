<script>
  import { getContext } from "svelte"

  let { id, visual } = $props()
  const figures = getContext("dossier-figures")
  // A nonempty client value tells Svelte to skip the server HTML range.
  const markup = $derived(figures()?.get(id ?? visual.id) ?? " ")
</script>

<!-- svelte-ignore hydration_html_changed -->
<div class="dossier-drawing-island">{@html markup}</div>
