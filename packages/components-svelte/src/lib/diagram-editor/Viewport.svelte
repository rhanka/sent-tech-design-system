<script lang="ts">
  import { cameraFit, clampZoom, zoomReadout, ARCHIMATE_MAX_DISPLAY_SCALE as max, ARCHIMATE_MIN_READABLE_SCALE as min } from "@sentropic/diagram-canvas";
  import {
    acquire, anchor, assignmentIssue, box, desk, dock, drawing, legacy, membership, nameOf, sides, snapMove,
    type Project, type OccurrenceRef, type Dock, type Gesture, type Guides, type Point, type Snap,
  } from "@sentropic/diagram-canvas/editor";
  import Icon from "../Icon.svelte";

  let { project, candidate, selected, editable, connecting, source, snap, select, edit, attach, abort, choose, miss, busy = $bindable(false) }: {
    project: Project; candidate?: Project; selected: OccurrenceRef | undefined; editable: boolean; connecting: boolean;
    source?: Dock; snap: Snap; select: (id: OccurrenceRef) => void; edit: (action: Gesture) => void;
    abort: () => void; miss: () => void; choose: (id: OccurrenceRef) => void;
    attach: (end: Dock) => void; busy?: boolean;
  } = $props();
  const gridId = $props.id();
  const shown = $derived(candidate ?? project);
  const scene = $derived(drawing(shown));
  let surface: HTMLDivElement;
  let width = $state(0), height = $state(0);
  let level = $state<number>();
  let pan = $state({ x: 0, y: 0 });
  const fit = $derived(cameraFit({ bounds: scene.bounds, viewWidth: width, viewHeight: height,
    windowHeight: height, maxDisplayScale: max, minReadableScale: min }));
  const zoom = $derived(level ?? fit.zoom);
  const origin = $derived({
    x: Math.max(0, (width - scene.bounds.width * zoom) / 2) - scene.bounds.x * zoom + pan.x,
    y: Math.max(0, (height - scene.bounds.height * zoom) / 2) - scene.bounds.y * zoom + pan.y,
  });
  const screenX = (x: number) => origin.x + x * zoom;
  const screenY = (y: number) => origin.y + y * zoom;
  interface Drag {
    pointer: number; panning: boolean; startedSource: boolean; start: Point; pan: Point; id?: OccurrenceRef; from?: Dock; moved: boolean;
    at: Point; point?: Point; guides?: Guides; member?: boolean; end?: Dock;
  }
  let space = $state(false);
  function panKeys(node: HTMLElement) {
    function key(e: KeyboardEvent) {
      if (e.code !== "Space" || e.isComposing || e.target !== node) return;
      e.preventDefault();
      space = e.type === "keydown";
    }
    node.addEventListener("keydown",key);
    node.addEventListener("keyup",key);
    return { destroy() {
      node.removeEventListener("keydown",key);
      node.removeEventListener("keyup",key);
    }};
  }
  let drag = $state<Drag>();

  function interrupted(e: PointerEvent) {
    if (drag?.pointer === e.pointerId) abort();
  }
  export function cancel() { drag = undefined; busy = false; }
  export function reveal(id: OccurrenceRef) {
    const r = box(shown, id);
    if (screenX(r.x) < 0 || screenX(r.x+r.width) > width) pan.x += width/2 - screenX(r.x+r.width/2);
    if (screenY(r.y) < 0 || screenY(r.y+r.height) > height) pan.y += height/2 - screenY(r.y+r.height/2);
  }
  function world(e: PointerEvent) {
    const rect = surface.getBoundingClientRect();
    return { x: (e.clientX - rect.left - origin.x) / zoom, y: (e.clientY - rect.top - origin.y) / zoom };
  }
  function hit(e: PointerEvent, side: Dock["side"], last?: Dock) {
    const at = world(e);
    const end = acquire(project,at,zoom,snap.magnets && !e.altKey,e.pointerType==="touch",last);
    if (!end) return;
    const r = box(project,end.occurrence);
    const middle = Math.abs(at.x-r.x-r.width/2) < r.width/3 && Math.abs(at.y-r.y-r.height/2) < r.height/3;
    return middle ? dock(end.occurrence,side) : end;
  }
  function down(e: PointerEvent) {
    if (drag) return abort();
    if (!e.isPrimary || e.button > 1) return;
    surface.focus({ preventScroll: true });
    const id = (e.target as Element).closest<HTMLElement>("[data-node]")?.dataset.node as OccurrenceRef | undefined;
    const at = world(e);
    const panning = space || e.button === 1 || (!connecting && (!editable || !id));
    const from = connecting && !panning ? source ?? hit(e,"east") : undefined;
    surface.setPointerCapture(e.pointerId);
    const startedSource = !source && !!from;
    if (from && !source) attach(from);
    drag = { pointer: e.pointerId, panning, startedSource, start: { x: e.clientX, y: e.clientY }, at,
      pan: {...pan}, moved: false, id: e.button === 1 ? undefined : id, from };
    busy = true;
  }
  function motion(e: PointerEvent) {
    if (!drag || drag.pointer !== e.pointerId) return;
    const dx = e.clientX - drag.start.x, dy = e.clientY - drag.start.y;
    const slop = e.pointerType === "touch" ? 10 : 3;
    if (!drag.moved && Math.hypot(dx, dy) < slop) return;
    drag.moved = true;
    drag.at = world(e);
    if (drag.from) {
      drag.end = hit(e,"west",drag.end);
    } else if (drag.panning) {
      pan = { x: drag.pan.x + dx, y: drag.pan.y + dy };
    } else if (drag.id && !connecting) {
      const r = box(project,drag.id);
      const result = snapMove(project,drag.id,{ x:r.x+dx/zoom, y:r.y+dy/zoom },zoom,
        e.altKey ? {...snap, grid:false, guides:false} : snap,drag.guides);
      drag.point = result.point;
      drag.guides = result.guides;
      drag.member = membership(project,drag.id,result.point,drag.at,snap.adopt && !e.altKey);
    }
  }
  function release(e: PointerEvent) {
    if (!drag || drag.pointer !== e.pointerId) return;
    motion(e);
    const { id, from, startedSource, point, member, moved, end } = drag;
    cancel();
    if (connecting) {
      if (!from) return miss();
      const target = moved ? end : startedSource ? undefined : hit(e,"west");
      if (target) attach(target);
      else miss();
    } else if (id && (!moved || point)) {
      select(id);
      const current = box(project,id);
      if (point && (point.x !== current.x || point.y !== current.y)) {
        edit({ op:"move", target:id, point, member });
      }
    }
  }
  function key(e: KeyboardEvent, id: OccurrenceRef) {
    const step = e.shiftKey ? 8 : 1;
    const r = box(project,id);
    if (editable && !busy && !connecting && ["ArrowLeft","ArrowRight","ArrowUp","ArrowDown"].includes(e.key)) {
      e.preventDefault();
      select(id);
      const point = { x: r.x + (e.key==="ArrowRight"?step:e.key==="ArrowLeft"?-step:0),
        y: r.y + (e.key==="ArrowDown"?step:e.key==="ArrowUp"?-step:0) };
      edit({ op:"move", target:id, point, member:membership(project,id,point,point,snap.adopt) });
    }
  }
</script>

<div class="viewport">
  <div class="surface" use:panKeys onblur={() => space=false} bind:this={surface} bind:clientWidth={width} bind:clientHeight={height}
    tabindex="-1" role="group" aria-label="Drawing" class:connecting
    onpointerdown={down} onpointermove={motion} onpointerup={release} onpointercancel={interrupted} onlostpointercapture={interrupted}>
    <svg width="100%" height="100%" aria-hidden="true">
      <g transform={`translate(${origin.x} ${origin.y}) scale(${zoom})`}>
        {#if editable && snap.grid}
          <defs><pattern id={gridId} width="8" height="8" patternUnits="userSpaceOnUse"><circle r="1.1" fill="var(--muted)" opacity=".45"/></pattern></defs>
          <rect x={-origin.x/zoom} y={-origin.y/zoom} width={width/zoom} height={height/zoom} fill={`url(#${gridId})`}/>
        {/if}
        {#if legacy(shown)}
        <rect {...desk} rx="18" fill="var(--accent)" fill-opacity={drag?.member ? .12 : .035} stroke={drag?.member ? "var(--accent)" : "var(--border)"} stroke-width="2" stroke-dasharray="8 6"/>
        <text x="54" y="66" font-size="16" font-weight="600" fill="var(--muted)">Dispatch desk</text>
        {/if}
        {@html scene.links}
        {#each scene.nodes as node (node.id)}
          {@const before = project.view.entityOccurrences[node.id]?.geometry}
          {#if candidate && before && (before.x !== node.x || before.y !== node.y)}
            <rect {...before} stroke="var(--accent)" stroke-width="2" stroke-dasharray="5 4" fill="none"/>
          {/if}
          {#if source && !assignmentIssue(project,source.occurrence,node.id)}
            <rect x={node.x-7} y={node.y-7} width={node.width+14} height={node.height+14} fill="none" stroke="var(--accent)" stroke-width="2" stroke-dasharray="6 4"/>
            <text x={node.x} y={node.y-18} fill="var(--accent)" font-size="17">Assign here</text>
          {/if}
          <g transform={`translate(${node.x} ${node.y})`}>{@html node.svg}</g>
          {#if connecting && snap.magnets}
            {#each sides as side}
              {#each [.25,.5,.75] as f}
                {@const pt = anchor(project,dock(node.id,side,f))}
                <circle cx={pt.x} cy={pt.y} r={f===.5?7:4} fill="var(--panel)" stroke="var(--accent)" stroke-width="2"/>
              {/each}
            {/each}
          {/if}
        {/each}
        {#if source}
          {@const pt = anchor(project,source)}
          <circle cx={pt.x} cy={pt.y} r="10" fill="var(--accent)" stroke="var(--panel)" stroke-width="3"/>
        {/if}
        {#if drag?.point && drag.id}
          {@const r = box(project,drag.id)}
          <rect {...drag.point} width={r.width} height={r.height} fill="var(--accent)" fill-opacity=".15" stroke="var(--accent)" stroke-width="3"/>
          <text x={drag.point.x} y={drag.point.y-12} fill="var(--accent)" font-size="18">{drag.point.x}, {drag.point.y} · {drag.member ? "Dispatch desk" : "Canvas"}</text>
          {#if drag.guides?.x !== undefined}<path d={`M${drag.guides.x} -100000v200000`} stroke="var(--accent)" stroke-width="2"/>{/if}
          {#if drag.guides?.y !== undefined}<path d={`M-100000 ${drag.guides.y}h200000`} stroke="var(--accent)" stroke-width="2"/>{/if}
        {:else if drag?.from && drag.moved}
          {@const a = anchor(project,drag.from)}
          {@const b = drag.end ? anchor(project,drag.end) : drag.at}
          <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="var(--accent)" stroke-width="3"/>
          <circle cx={b.x} cy={b.y} r="8" fill="var(--accent)"/>
        {/if}
      </g>
    </svg>
    {#each scene.nodes as node (node.id)}
      <button data-node={node.id} aria-label={nameOf(node.id,shown)} aria-pressed={node.id===selected}
        class:changed={candidate && (!project.view.entityOccurrences[node.id] || box(project,node.id).x !== node.x || box(project,node.id).y !== node.y)}
        style:left={screenX(node.x)+"px"} style:top={screenY(node.y)+"px"}
        style:width={node.width*zoom+"px"} style:height={node.height*zoom+"px"}
        onfocus={() => { if (!drag) reveal(node.id); }}
        onclick={(e) => { if (!e.detail) choose(node.id); }}
        onkeydown={e => key(e,node.id)}>
        {#if project.placement.locks[node.id]}<span class="pinned"><Icon name="map-pin" size={13}/> Pinned</span>{/if}
      </button>
    {/each}
  </div>
  <div class="camera">
    <button onclick={() => {level=undefined; pan={x:0,y:0};}}>Fit</button>
    <button aria-label="Zoom out" disabled={zoom<=min} onclick={() => level=clampZoom(zoom-.05,{minZoom:min,maxZoom:max})}>−</button>
    {zoomReadout(zoom,max)}%
    <button aria-label="Zoom in" disabled={zoom>=max} onclick={() => level=clampZoom(zoom+.05,{minZoom:min,maxZoom:max})}>+</button>
  </div>
</div>

<style>
  .viewport { position: relative; min-width: 0; background: var(--sheet); }
  .surface { position: absolute; inset: 0; cursor: grab; touch-action: none; overflow: clip; user-select: none; }
  .surface button { position: absolute; background: transparent; border: none; cursor: grab; border-radius: 2px; }
  .surface button[aria-pressed=true], .surface button.changed, .surface button:hover { outline: 2px solid var(--accent); outline-offset: 4px; }
  .surface button:focus-visible { outline: 3px double var(--accent); outline-offset: 5px; }
  .surface.connecting,.connecting button { cursor: crosshair; }
  .pinned, .camera { display: flex; align-items: center; gap: 4px; position: absolute; border-radius: 7px; }
  .pinned { bottom: -14px; left: 8px; background: var(--accent); color: var(--on-accent); padding: 3px 6px; font-size: 11px; }
  .camera { bottom: 14px; right: 14px; padding: 3px; border: 1px solid var(--border); background: var(--panel); font-size: 12px; font-variant-numeric: tabular-nums; }
  .camera button { padding: 6px 10px; }
  @media (pointer:coarse) { .camera button { min-height:44px; min-width:44px; } }
</style>
