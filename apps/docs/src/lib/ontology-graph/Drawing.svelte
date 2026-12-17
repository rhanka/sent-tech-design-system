<script lang="ts">
  import type { TeachingScene } from "@sentropic/diagram-canvas/diagram-render";

  let { scene, fr, active, data, disjoint, scale, choose, legend = false }: {
    scene: TeachingScene; fr: boolean; active?: string;
    data: boolean; disjoint: boolean; scale: number; choose: (id: string) => void; legend?: boolean;
  } = $props();

  type Point = { x: number; y: number };
  const points = (path: Point[]) => path.map(p => p.x + "," + p.y).join(" ");
  const symbols = $derived(scene.symbols.filter(s => s.radius || data));
  const edges = $derived(scene.edges.filter(e => (data || e.kind !== "data") && (disjoint || e.kind !== "disjoint")));
  const positions = $derived(new Map([
    ...symbols.map(s => [s.id,s] as const), ...edges.map(e => [e.id,e.plate] as const)
  ]));
  const order = $derived([...new Set(scene.items.map(i => i.hit).filter(id => positions.has(id)))]);
  let cursor = $state("");
  const stop = $derived(order.includes(cursor) ? cursor : active && order.includes(active) ? active : order[0]);
  let svg = $state<SVGSVGElement>();
  const describe = (id: string) => scene.items.find(i => i.id === id)!.description;
  const local = (id: string) => "e" + scene.items.findIndex(i => i.hit === id);

  export function reveal(id: string, focus = false) {
    const p = positions.get(id);
    if (!p || !svg) return;
    const viewport = svg.parentElement!;
    const left = (p.x - scene.x) * scale, top = (p.y - scene.y) * scale;
    if (left - 72*scale < viewport.scrollLeft || left + 72*scale > viewport.scrollLeft + viewport.clientWidth)
      viewport.scrollLeft = left - viewport.clientWidth / 2;
    if (top - 72*scale < viewport.scrollTop || top + 72*scale > viewport.scrollTop + viewport.clientHeight)
      viewport.scrollTop = top - viewport.clientHeight / 2;
    if (focus) {
      cursor = id;
      svg.querySelector<SVGGElement>('[data-hit="' + local(id) + '"]')?.focus({ preventScroll: true });
    }
  }

  function keydown(event: KeyboardEvent, id: string, owner: string) {
    if (event.key === " " || event.key === "Enter") {
      event.preventDefault();
      if (!event.repeat) choose(owner);
      return;
    }
    const delta: Record<string, number[]> = { ArrowUp:[0,-1], ArrowDown:[0,1], ArrowLeft:[-1,0], ArrowRight:[1,0] };
    const dir = delta[event.key];
    if (dir) {
      event.preventDefault();
      const p = positions.get(id)!;
      let best = Infinity, next = id;
      for (const candidate of order) {
        const q = positions.get(candidate)!;
        const dx = q.x-p.x, dy = q.y-p.y;
        const along = dx*dir[0] + dy*dir[1];
        const distance = (dx*dx + dy*dy) / along;
        if (along > 0 && distance < best) { best = distance; next = candidate; }
      }
      reveal(next,true);
    } else if (["PageDown","PageUp","Home","End"].includes(event.key)) {
      event.preventDefault();
      const i = order.indexOf(id);
      reveal(event.key === "Home" ? order[0] : event.key === "End" ? order[order.length-1] :
        order[(i + (event.key === "PageDown" ? 1 : -1) + order.length) % order.length],true);
    }
  }
</script>

{#snippet ring(radius: number, double: boolean)}
  <circle class="class" r={radius} />
  {#if double}<circle class="inner" r={radius-5} />{/if}
{/snippet}

{#snippet pair()}
  <circle class="inner" cx="-8" r="6" /><circle class="inner" cx="8" r="6" />
{/snippet}

{#snippet head(kind: string, vertices: Point[])}
  {#if vertices.length}
    <polygon class="head" class:hollow={kind === "subclass"} points={points(vertices)} />
  {/if}
{/snippet}

{#snippet plate(kind: string, w: number, h: number)}
  <rect class="plate" class:object={kind === "object"} class:data={kind === "data"}
    x={-w/2} y={-h/2} width={w} height={h} />
{/snippet}

{#if legend}
  <ul class="legend" aria-label={fr ? "Légende · Ontologie déclarée" : "Legend · Declared ontology"}>
    {#each [
      ["class",fr ? "Classe" : "Class"], ["equivalent",fr ? "Équivalence" : "Equivalent"],
      ["object",fr ? "Objet" : "Object property"], ["data",fr ? "Données" : "Datatype property"],
      ["terminal",fr ? "Type" : "Datatype"], ["subclass",fr ? "Sous-classe" : "Subclass"], ["disjoint","Disjoint"]
    ] as [kind,label]}
      <li>
        <svg aria-hidden="true" width="32" height="26" viewBox="-16 -13 32 26">
          {#if kind === "class" || kind === "equivalent"}
            {@render ring(11,kind === "equivalent")}
          {:else if kind === "disjoint"}
            {@render pair()}
          {:else if kind === "terminal"}
            <rect class="terminal" x="-13" y="-7" width="26" height="14" />
          {:else if kind === "subclass"}
            <path class="shaft dashed" d="M-16 0H12" />
            {@render head(kind,[{x:2,y:5},{x:14,y:0},{x:2,y:-5}])}
          {:else}
            {@render plate(kind,30,18)}
          {/if}
        </svg>
        {label}
      </li>
    {/each}
  </ul>
{:else}
  <svg class="drawing" bind:this={svg} role="group" aria-label={fr ? "Ontologie déclarée" : "Declared ontology"}
    width={scene.width * scale} height={scene.height * scale} viewBox="{scene.x} {scene.y} {scene.width} {scene.height}">
    {#each edges as e (e.id)}
      <g class:chosen={active === e.id} aria-hidden="true">
        <polyline class="shaft" class:dashed={e.kind === "subclass"} points={points(e.points)} />
        {#if e.leader.length}<polyline class="shaft" points={points(e.leader)} />{/if}

      </g>
    {/each}
    {#each symbols as s (s.id)}
      <g role="button" aria-current={s.id === active ? "true" : undefined} tabindex={s.id === stop ? 0 : -1}
        aria-label={s.radius ? (fr ? "Classe · " : "Class · ") + s.lines.join(" ") : describe(s.owners[0])}
        data-hit={local(s.id)} data-kind={s.radius ? "class" : "terminal"} transform="translate({s.x} {s.y})"
        onfocus={() => cursor = s.id} onclick={() => choose(s.owners[0])}
        onkeydown={event => keydown(event,s.id,s.owners[0])}>
        {#if s.radius}
          {@render ring(s.radius,s.lines.length > 1)}
          {@const offset = s.radius + 6}
          <path class="halo" d="M{-offset} {-offset+16}v-16h16 M{offset-16} {-offset}h16v16
            M{offset} {offset-16}v16h-16 M{-offset+16} {offset}h-16v-16" />
          <circle class="focus" r={s.radius+13} />
        {:else}
          <rect class="terminal" x={-s.w/2} y={-s.h/2} width={s.w} height={s.h} />
          <rect class="halo" x={-s.w/2-6} y={-s.h/2-6} width={s.w+12} height={s.h+12} />
          <rect class="focus" x={-s.w/2-11} y={-s.h/2-11} width={s.w+22} height={s.h+22} />
        {/if}
        {#each s.lines as line,i}
          <text y={5 + (i - (s.lines.length-1)/2)*20}>{line}</text>
        {/each}
      </g>
    {/each}
    {#each edges as e (e.id)}
      {@const p = e.plate}
      <g role="button" aria-current={e.id === active ? "true" : undefined} tabindex={e.id === stop ? 0 : -1}
        aria-label={describe(e.owner)} data-hit={local(e.id)} data-kind={e.kind}
        onfocus={() => cursor = e.id} onclick={() => choose(e.owner)}
        onkeydown={event => keydown(event,e.id,e.owner)}>
        {@render head(e.kind,e.head)}
        <polyline class="hit" points={points(e.points)} />
        <g transform="translate({p.x} {p.y})">
          <rect class="touch" x={-p.w/2} y="-20" width={p.w} height="40" />
          {@render plate(e.kind,p.w,p.h)}
          <rect class="halo" x={-p.w/2-4} y={-p.h/2-4} width={p.w+8} height={p.h+8} />
          <rect class="focus" x={-p.w/2-9} y={-p.h/2-9} width={p.w+18} height={p.h+18} />
          {#if e.kind === "disjoint"}<g transform="translate({-p.w/2+22} 0)">{@render pair()}</g>{/if}
          <text class="predicate" x={e.kind === "disjoint" ? 18 : 0} y="5">{e.label}</text>
          {#if e.kind === "data"}<text class="mono" y={-p.h/2-5}>{fr ? "donnée" : "data"}</text>{/if}
        </g>
      </g>
    {/each}
  </svg>
{/if}

<style>
  svg { display:block; overflow:visible; flex:none; font: 16px var(--st-font-sans, system-ui, sans-serif); }
  .drawing { margin:auto; max-width:none; }
  text { fill:var(--st-component-ontologyGraph-text); text-anchor:middle; pointer-events:none; }
  .predicate { font-size:14px; }
  .class,.inner,.terminal,.shaft,.head { stroke:var(--st-component-ontologyGraph-outline); stroke-width:2; }
  .class { fill:var(--st-component-ontologyGraph-classFill); }
  .inner,.shaft { fill:none; }
  .terminal { fill:var(--st-component-ontologyGraph-datatypeFill); stroke:var(--st-component-ontologyGraph-datatypeStroke); }
  .terminal ~ text { fill:var(--st-component-ontologyGraph-datatypeText); }
  .shaft,.head { stroke:var(--st-component-ontologyGraph-shaft); stroke-linejoin:round; }
  .head { fill:var(--st-component-ontologyGraph-shaft); }
  .dashed { stroke-dasharray:8 6; }
  .hollow,.plate { fill:var(--st-component-ontologyGraph-defaultFill); }
  .object { fill:var(--st-component-ontologyGraph-objectPlate); }
  .data { fill:var(--st-component-ontologyGraph-dataPlate); }
  .hit { vector-effect:non-scaling-stroke; stroke:transparent; stroke-width:24; fill:none; }
  .touch { fill:transparent; stroke:transparent; stroke-width:12; vector-effect:non-scaling-stroke; }
  [role="button"] { cursor:pointer; outline:none; }
  .focus,.halo { fill:none; pointer-events:none; stroke-width:3.5; }
  .chosen .shaft { stroke-width:3.5; }
  [aria-current="true"] .halo { stroke:var(--st-component-ontologyGraph-selected); }
  [role="button"]:hover .focus,[role="button"]:focus-visible .focus {
    stroke:var(--st-component-ontologyGraph-focus); stroke-dasharray:5 4; stroke-width:2;
  }
  .legend { display:flex; flex-wrap:wrap; align-items:center; gap:4px 16px; margin:0; padding:0; font-size:.78rem; }
  li { display:flex; gap:5px; align-items:center; }
  .mono { display:none; }
  @media (forced-colors:active), (monochrome), print {
    svg { forced-color-adjust:none; --st-component-ontologyGraph-outline: CanvasText;
      --st-component-ontologyGraph-datatypeText:CanvasText; --st-component-ontologyGraph-datatypeStroke:CanvasText;
      --st-component-ontologyGraph-shaft:CanvasText; --st-component-ontologyGraph-text:CanvasText;
      --st-component-ontologyGraph-selected:Highlight; --st-component-ontologyGraph-focus:Highlight; }
    .mono { display:block; font-size:12px; paint-order:stroke; stroke:Canvas; stroke-width:4; }
    .class,.plate,.terminal,.hollow { fill:Canvas; }
    .object,.data { stroke:CanvasText; }
  }
</style>
