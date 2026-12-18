<script lang="ts">
  import { palette, miniature, type Concept } from "@sentropic/diagram-canvas/editor";

  let { announce }: { announce: (text: string) => void } = $props();
  const layers: Record<string,string> = {
    business:"Business", application:"Application", technology:"Technology", physical:"Physical",
    strategy:"Strategy", motivation:"Motivation", implementation:"Implementation & Migration", none:"Other",
  };
  let layer = $state("business");
  let query = $state("");
  let search: HTMLInputElement;
  let pending = $state(false);
  let chosen = $state<Concept>();
  let recent = $state<Concept[]>([]);
  const filter = $derived(query.trim().toLowerCase());
  const results = $derived(palette.filter(row => filter
    ? [row.name, row.aspect, layers[row.layer], row.id].join(" ").toLowerCase().includes(filter)
    : layer==="all" || row.layer===layer));

  export function focus() { search.focus(); search.select(); }
  export function reset() { pending=false; chosen=undefined; announce(""); }
  function choose(row: Concept, operator?: "and"|"or") {
    pending = row.id==="junction" && !operator;
    if (pending) {
      chosen = undefined;
      announce("Choose a Junction operator");
      return;
    }
    chosen = row;
    recent = [row,...recent.filter(item => item.id!==row.id)].slice(0,3);
    announce(row.name + (operator ? " · " + operator.toUpperCase() : "") + " selected");
  }
</script>

<div class="palette">
  <div class="filters">
    <input type="search" aria-label="Search all layers" placeholder="Search all layers" bind:this={search}
      bind:value={query} oninput={reset}
      onkeydown={e => { if (e.key==="Enter" && !e.isComposing && results[0]) choose(results[0]); }}/>
    <select aria-label="Palette layer" bind:value={layer} onchange={() => { query=""; reset(); }}>
      <option value="all">All layers</option>
      {#each Object.entries(layers) as [id,label]}<option value={id}>{label}</option>{/each}
    </select>
    {#if pending}
      <div class="recent">Operator
        <button onclick={() => choose(palette.find(row=>row.id==="junction")!,"and")}>AND</button>
        <button onclick={() => choose(palette.find(row=>row.id==="junction")!,"or")}>OR</button>
      </div>
    {:else if !filter && recent.length}
      <div class="recent">Recent
        {#each recent as item}<button onclick={() => choose(item)}>{item.name}</button>{/each}
      </div>
    {/if}
  </div>
  {#each results as row (row.id)}
    <button data-concept={row.id} aria-pressed={chosen?.id===row.id} onclick={() => choose(row)}>
      <svg aria-hidden="true" width="44" height="32" viewBox={row.id==="junction"?"-10 -10 40 40":"-2 -2 144 100"}>
        {@html miniature(row)}
      </svg>
      <span>{row.name}<small>{layers[row.layer]} · {row.aspect}</small></span>
    </button>
  {:else}<p>No matching concepts</p>{/each}
</div>

<style>
  .palette { padding:0 6px 12px; }
  .filters { position:sticky; top:0; background:var(--panel); display:grid; gap:8px; padding:4px 0 12px; }
  input,select,button { font:inherit; color:inherit; border-radius:6px; padding:8px; width:100%; }
  input,select { min-width:0; border:1px solid var(--border); background:var(--sheet); }
  button { display:flex; align-items:center; text-align:left; gap:12px; cursor:pointer; border:0; background:none; font-weight:600; min-height:46px; }
  svg { flex:none; }
  svg :global(text) { display:none; }
  button:hover,button[aria-pressed=true] { background:var(--tint); color:var(--accent); }
  small { display:block; font-size:12px; font-weight:400; color:var(--muted); }
  .recent { display:flex; align-items:center; flex-wrap:wrap; gap:4px; }
  .recent button { width:auto; padding:5px; color:var(--accent); background:var(--tint); min-height:32px; }
</style>
