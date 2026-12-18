<script lang="ts">
  import { onMount, tick, untrack } from "svelte";
  import {
    allowsAssignment, assignment, batch, box, dock, idsOf, membership, nameOf, sides,
    snapDefaults, type Batch, type Dock, type Editor, type EditorState,type Snapshot,type Project,type GestureKind,type Review, type Gesture, type OccurrenceRef,
    type Preview, type ProposalPort, type Snap,
  } from "@sentropic/diagram-canvas/edit-bridge";
  import Button from "../Button.svelte";
  import Icon from "../Icon.svelte";
  import Reader from "./Reader.svelte";
  import Viewport from "./Viewport.svelte";

  let { initial,host, ask, ready, proposalNote }: {
    initial:Project;host:Editor;
    proposalNote?: string;
    ask?: (snapshot: Snapshot, opId: string) => Batch | Promise<Batch>;
    ready?: (port: ProposalPort) => void;
  } = $props();
  let editor = $state.raw<Editor>();
  let snapshot = $state.raw<EditorState>();
  let requested = $state(false);
  let preview = $state.raw<Preview>();
  let selected = $state(untrack(()=>idsOf(initial)[0]!));
  let shown = $state.raw<Preview>();
  let cancelled=false;
  let proposing=$state(false);
  const modes = ["View", "Edit"] as const;
  const axes = ["x", "y"] as const;
  let mode = $state<(typeof modes)[number]>("Edit");
  let snapOpen = $state(false);
  let connecting = $state(false), busy = $state(false), saving = $state(false), waiting = $state(false);
  let source = $state<Dock>(), message = $state(""), error = $state("");
  let drawer = $state<"model" | "properties" | "">("");
  let snap = $state<Snap>({...snapDefaults});
  let surface = $state<Viewport>();
  const project = $derived(snapshot?.project ?? initial);
  const ids=$derived(idsOf(project));
  const editable = $derived(mode === "Edit" && !preview && !saving && !proposing);
  const pinned = $derived(project.placement.locks[selected]);
  const locks = $derived(Object.values(project.placement.locks));
  const relations = $derived(Object.values(project.view.relationOccurrences));
  const toggles = ["grid","guides","magnets","adopt"] as const;
  const labels = { grid:"Grid", guides:"Guides", magnets:"Magnets", adopt:"Adopt container" };
  const uid = () => crypto.randomUUID();
  const point = (p: { x:number; y:number }) => p.x + ", " + p.y;
  const kind = (id: OccurrenceRef) => project.document.entities[project.view.entityOccurrences[id]!.entity]!.type.slice(9);
  const type = (id: OccurrenceRef) => project.document.relations[project.view.relationOccurrences[id]!.relation]!.type;

  function present(result:Review) {
    if ("proposalId" in result) {
      cancel();
      preview=structuredClone(result);
      drawer="properties";
      message="Review before saving";
    } else message=result.kind==="conflict"?"The drawing changed. Review a fresh proposal.":result.diagnostics.map(d=>d.message).join(" · ");
  }
  async function propose(request: Batch, fromAsk=false):Promise<Review> {
    if(!editor || busy || !editable) return {kind:"refused",diagnostics:[{opIndex:null,severity:"error",code:"busy",path:"",refs:[],message:"Editor busy or read-only",recovery:"Try again in Edit mode."}]};
    proposing=true;
    try {
      const result=await editor.agent.propose(request);
      requested=fromAsk;
      present(result);
      return structuredClone(result);
    } finally {proposing=false;}
  }
  onMount(() => {
    let disposed=false;
    host.inspect().then(state=>{
      if(disposed)return;
      editor=host;
      snapshot=state;
      ready?.({read:async()=>({...await host.agent.read(),busy:busy||saving}),propose:request=>propose(request)});
    }).catch(reason=>error="Could not open saved drawing. "+String(reason));
    return ()=>{disposed=true;cancelled=true;editor=undefined;};
  });

  function cancel() {
    snapOpen = false;
    surface?.cancel();
    source = undefined;
    connecting = false;
    message = "";
  }
  function select(id: OccurrenceRef) {
    selected = id;
    message = "";
  }
  function choose(id: OccurrenceRef) {
    if (connecting) attach(dock(id,source?"west":"east"));
    else select(id);
    drawer = "";
    surface?.reveal(id);
  }
  function changeSide(value: string) {
    const side = sides.find(side => side === value);
    if (source && side) source = dock(source.occurrence, side);
  }
  function autoLayout() {
    if (snapshot) return propose(batch(snapshot, uid(), [{ op: "layout", scope: "view", respectPins: true }]));
  }
  function attach(end: Dock) {
    if (!editable) return;
    if (!source) { source = end; select(end.occurrence); return; }
    const from = source;
    cancel();
    void save(assignment(from,end),"drop");
  }
  async function display(review:Preview) {
    shown=review;
    await tick();
    await new Promise<void>(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve())));
    return cancelled || document.hidden || !editor ? null : shown ?? null;
  }
  async function save(action: Gesture | "undo" | "redo" | "accept",kind:GestureKind="toolbar") {
    if(!editor||!snapshot||busy||proposing||saving||mode!=="Edit"||(preview&&action!=="accept"))return;
    saving=true;
    cancelled=false;
    cancel();
    try {
      const result=action==="accept"?await editor.accept(preview!):await editor.gesture(snapshot,uid(),action,kind,display);
      if(!editor)return;
      snapshot=await editor.inspect();
      if("outcome" in result){
        preview=undefined;
        drawer="";
        message=action==="accept"?"Proposal accepted":"Changes saved";
      }else{
        if(result.kind==="conflict")preview=undefined;
        present(result);
      }
    }catch(reason){message=String(reason);}
    finally{shown=undefined;saving=false;}
  }
  async function reject(){
    if(!editor||saving||!preview)return;
    saving=true;
    try{
      const result=await editor.reject(preview.proposalId);
      if(typeof result!=="string")return present(result);
      preview=undefined;
      drawer="";
      message=result==="rejected"?"Rejected · drawing unchanged":result;
    }finally{saving=false;}
  }
  async function request() {
    if (!ask || !editor) return;
    waiting = true;
    try { await propose(await ask(await editor.agent.read(),uid()),true); }
    catch (reason) { message = String(reason); }
    finally { waiting = false; }
  }
  function coordinates(e: SubmitEvent) {
    e.preventDefault();
    const fields = new FormData(e.currentTarget as HTMLFormElement);
    const point = { x:Number(fields.get("x")), y:Number(fields.get("y")) };
    const r = box(project,selected);
    const centre = { x:point.x+r.width/2, y:point.y+r.height/2 };
    void save({ op:"move", target:selected, point, member:membership(project,selected,point,centre,snap.adopt) },'submit');
  }
  // The listener belongs to this editor only. Native controls keep their own shortcuts.
  function shortcuts(node: HTMLElement) {
    const local=(e:Event)=>{if(!e.isTrusted){e.preventDefault();e.stopImmediatePropagation();}};
    const inputs=["pointerdown","pointerup","keydown","click","submit"];
    for(const input of inputs)node.addEventListener(input,local,true);
    node.addEventListener("keydown",shortcut);
    return { destroy: () => {for(const input of inputs)node.removeEventListener(input,local,true);node.removeEventListener("keydown",shortcut);} };
  }
  function shortcut(e: KeyboardEvent) {
    if (e.isComposing || (e.target as Element).matches("input,select,textarea,[contenteditable]")) return;
    if (e.key==="Escape") {
      if(saving)cancelled=true;
      else if (busy || connecting || snapOpen) cancel();
      else if (preview) reject();
      else drawer = "";
    }
    if (editable && (e.metaKey || e.ctrlKey) && ["z","y"].includes(e.key.toLowerCase())) {
      e.preventDefault();
      void save(e.shiftKey || e.key.toLowerCase()==="y" ? "redo" : "undo");
    }
  }
</script>

{#if error}<p role="alert">{error}</p>{/if}
<div class:printOnly={!!editor}><Reader {project}/></div>
{#if editor && snapshot}
  <section class="editor" aria-label="Diagram editor" use:shortcuts>
    <header>
      <span class="logo"><Icon name="network" size={22}/></span>
      <span class="crumb">Loan exchange <Icon name="chevron-right" size={14}/></span>
      <h1>Business Actor Co-operation</h1>
      <div class="modes">
        {#each modes as choice}
          <button disabled={saving || busy || !!preview} aria-pressed={mode===choice} onclick={() => { cancel(); mode = choice; }}>{choice}</button>
        {/each}
      </div>
      {#if ask && mode==="Edit"}
        <Button icon="sparkles" title="Preview a proposal to complete the assignment and tidy this view" size="sm" disabled={!editable || waiting || busy} onclick={request}>{waiting?"Asking…":"Ask Astra"}</Button>
      {/if}
    </header>
    <div class="tools">
      <button class="compact" onclick={() => drawer=drawer==="model"?"":"model"}>Model</button>
      {#if mode==="Edit"}
        <button aria-pressed={!connecting} disabled={!editable} onclick={cancel}>Select</button>
        <button aria-pressed={connecting} disabled={!editable} onclick={() => { source=undefined; connecting=!connecting; message=""; }}>
          <Icon name="link" size={16}/> Connect
        </button>
        <span class="divider"></span>
        {#each ["undo","redo"] as action}
          <button disabled={!editable || busy || !(action==="undo"?snapshot.undo:snapshot.redo)}
            onclick={() => save(action==="undo"?"undo":"redo")}>
            <span class:flip={action==="redo"}><Icon name="rotate-ccw" size={15}/></span>{action==="undo"?"Undo":"Redo"}
          </button>
        {/each}
        <span class="divider"></span>
        <button class="compact" aria-expanded={snapOpen} onclick={() => snapOpen=!snapOpen}>Snap <Icon name="chevron-down" size={14}/></button>
        <div class="snap" class:expanded={snapOpen}>
        {#each toggles as key}
          <label><input type="checkbox" role="switch" bind:checked={snap[key]} disabled={!editable}/>{labels[key]}</label>
        {/each}
        <button title="Restore snapping defaults" disabled={!editable} onclick={() => snap={...snapDefaults}}>Reset</button>
        </div>
        <button class="layout" disabled={!editable || busy} onclick={autoLayout}>
          <Icon name="layout-grid" size={15}/> Auto-layout
        </button>
      {/if}
      <button class="compact" onclick={() => drawer=drawer==="properties"?"":"properties"}>Properties</button>
    </div>
    <main>
      <aside class="model" class:open={drawer==="model"}>
        <h2><Icon name="layers" size={17}/> Model <small>{ids.length}</small></h2>
        {#each ["actor","role","collaboration","interaction"] as group}
          <h3>{group==="actor"?"Actors":group==="role"?"Roles":group}</h3>
          {#each ids.filter(id => kind(id)===group) as id}
            <button aria-pressed={selected===id} onclick={() => choose(id)}>
              <Icon name={group==="actor"?"user-round":group==="role"?"shield-check":group==="interaction"?"handshake":"users"} size={16}/>
              {nameOf(project,id)}
              {#if project.placement.locks[id]}<Icon name="map-pin" size={14}/>{/if}
            </button>
          {/each}
        {/each}
      </aside>
      <Viewport bind:this={surface} {project} review={preview??shown} {selected} {editable} {connecting} {source}
        {snap} {select} edit={save} {attach} bind:busy/>
      <aside class="properties" class:open={drawer==="properties"}>
        {#if preview}
          <h2><Icon name="sparkles"/> Review changes</h2>
          {#if requested && proposalNote}<p>{proposalNote}</p>{/if}
          {#each ["model","placement"] as section}
            <h3>{section==="model"?"Model":"Placement"}</h3>
            {#each section==="model"?preview.changes.model:preview.changes.placement as change}
              <p>{change.refs.join(", ")} · {change.path}</p>
              <small>{JSON.stringify(change.before)} → {JSON.stringify(change.after)}</small>
            {:else}<p>Unchanged</p>{/each}
          {/each}
          {#each preview.diagnostics as issue}<p>{issue.message}</p>{/each}
          {#each locks as lock}
            <p><Icon name="map-pin" size={15}/> {nameOf(project,lock.occurrence)} at {point(lock)}</p>
          {/each}
          <div class="actions">
            <Button size="sm" variant="secondary" disabled={saving} onclick={reject}>Reject</Button>
            <Button size="sm" disabled={saving} onclick={() => save("accept")}>Accept</Button>
          </div>
        {:else}
          <h2><Icon name="settings" size={17}/> Properties</h2>
          <h3>Business {kind(selected)}</h3>
          <strong>{nameOf(project,selected)}</strong>
          {#if connecting}
            <h3>Assignment</h3>
            <p>{source?"Choose a target for "+nameOf(project,source.occurrence):"Choose a source in the model or drawing."}</p>
            {#if source}
              {@const from = source.occurrence}
              <label>Source side <select value={source.side} onchange={e => changeSide(e.currentTarget.value)}>
                {#each sides as side}<option>{side}</option>{/each}
              </select></label>
              <h3>Allowed targets</h3>
              {#each ids.filter(id => allowsAssignment(project,from,id)) as id}
                <button class="change" onclick={() => choose(id)}>→ {nameOf(project,id)}</button>
              {:else}<p>No valid assignment in this view.</p>{/each}
            {/if}
            <button onclick={cancel}>Cancel</button>
          {:else}
            <h3>View position</h3>
            {#key snapshot.base.projectDigest+selected}
              <form onsubmit={coordinates}>
                <div class="coords">
                  {#each axes as key}
                    <label>{key.toUpperCase()}<input name={key} type="number" step="any" required readonly={!editable}
                      value={box(project,selected)[key]}/></label>
                  {/each}
                </div>
                {#if mode==="Edit"}<Button type="submit" size="sm" variant="secondary" disabled={!editable}>Move & pin</Button>{/if}
              </form>
            {/key}
            {#if pinned}<p><Icon name="map-pin" size={14}/> Position pinned</p>
              {#if editable}<button class="link" onclick={() => save({op:"unpin",target:selected})}>Unpin</button>{/if}
            {:else}<p>Free to move</p>{/if}
            <h3>Container</h3>
            <p>{project.constraints.members.includes(selected)?"Dispatch desk":"Canvas"}</p>
          {/if}
          <h3>Relationships</h3>
          {#each relations.filter(r => r.endpoints.some(end => end.occurrence===selected)) as r}
            {@const edge = project.constraints.glue[r.id]}
            {@const outgoing = selected===edge.source.occurrence}
            {@const other = outgoing ? edge.target : edge.source}
            <button class="change" onclick={() => choose(other.occurrence)}>{outgoing?"→":"←"} {nameOf(project,other.occurrence)}
              <small>{type(r.id)} · {outgoing?edge.source.side:edge.target.side}</small></button>
          {:else}<p>No relationships</p>{/each}
        {/if}
      </aside>
    </main>
    {#if shown}
      <output aria-live="polite">
        {#each [...shown.changes.model,...shown.changes.placement] as change}
          <span>{change.refs.join(", ")} {change.path} → {JSON.stringify(change.after)}</span>
        {/each}
        {#each shown.diagnostics as issue}<span>{issue.message}</span>{/each}
      </output>
    {/if}
    <footer>
      <span role="status">{saving?"Saving…":connecting?(source?"Assignment · choose target":"Assignment · choose source"):message || (editable?"Drag a card to pin it":"View only")}</span>
      <span>{relations.length} relationships</span><span>{locks.length} pinned</span>
      <span><Icon name="check-circle-2" size={15}/> {saving ? "Pending" : snapshot.sequence ? "Saved" : "Ready"}</span>
    </footer>
  </section>
{/if}

<style>
  output { position:absolute; z-index:5; bottom:42px; background:var(--panel); padding:8px; max-width:90%; max-height:30%; overflow:auto; }
  output span { display:block; }
  small,output { overflow-wrap:anywhere; }
  .printOnly { display: none; }
  .editor {
    --panel: var(--st-semantic-surface-default,#fff);
    --sheet: var(--st-semantic-surface-subtle,#f6f8fb);
    --border: var(--st-semantic-border-subtle,#dce2ea);
    --accent: var(--st-semantic-action-primary,#2458ce);
    --on-accent: var(--st-semantic-action-primaryText,#fff);
    --muted: var(--st-semantic-text-secondary,#556479);
    --tint: color-mix(in srgb, var(--accent) 10%, var(--panel));
    --st-component-button-primaryBackground: var(--accent);
    --st-component-button-primaryText: var(--on-accent);
    --st-component-button-secondaryBackground: var(--sheet);
    --st-component-button-secondaryText: var(--accent);
    --st-component-button-secondaryBorder: var(--border);
    font: 13px/1.5 var(--st-font-sans,system-ui,sans-serif);
    color: var(--st-semantic-text-primary,#18263a);
    background: var(--panel);
    height: var(--diagram-editor-height,100dvh);
    min-height: 460px;
    display: grid;
    grid-template-rows: auto auto 1fr auto;
    container-type: inline-size;
  }
  .editor :global(*) { box-sizing: border-box; }
  header,.tools,footer,h2,.crumb,.logo,.modes,.coords,.actions,footer span,label,button {
    display:flex; align-items:center; gap:7px;
  }
  header,.tools,footer { padding: 12px 18px; border-bottom: 1px solid var(--border); }
  header { gap: 12px; }
  .logo { background: var(--accent); color: var(--on-accent); padding: 7px; border-radius: 9px; }
  .crumb,small,p,footer { color: var(--muted); }
  h1,h2,h3,p { margin: 0; }
  h1 { font-size: 17px; letter-spacing:-.03em; line-height:1.25; }
  h2 { font-size: 14px; }
  h2 small { margin-left:auto; }
  h3 { font-size: 11px; text-transform: uppercase; letter-spacing:.08em; color:var(--muted); margin:22px 0 7px; }
  strong { font-size: 18px; line-height:1.25; }
  .modes { margin-left:auto; background:var(--sheet); padding:3px; border:1px solid var(--border); border-radius:9px; }
  button, .editor :global(.camera button) { background:none; border:none; color:inherit; font:inherit; cursor:pointer; border-radius:6px; padding:7px 9px; font-weight:550; }
  button:hover, button[aria-pressed=true],.editor :global(.camera button:hover) { color:var(--accent); background:var(--tint); }
  .editor :global(button:disabled) { opacity:.48; cursor:default; }
  .editor :global(:focus-visible) { outline:2px solid var(--accent); outline-offset:2px; }
  .tools { padding-block:9px; gap:6px; flex-wrap:wrap; }
  .snap { display:contents; }
  .tools label { padding:6px; cursor:pointer; }
  input[type=checkbox] { appearance:none; height:16px; width:28px; margin:0; background:var(--muted); border-radius:16px; cursor:pointer; }
  input[type=checkbox]:before { display:block; content:""; margin:3px; width:10px; height:10px; background:var(--panel); border-radius:50%; }
  input:checked { background:var(--accent); }
  input:checked:before { transform:translateX(12px); }
  .divider { width:1px; height:22px; background:var(--border); margin:0 6px; }
  .flip { transform:scaleX(-1); }
  .layout { margin-left:auto; }
  main { display:grid; position:relative; grid-template-columns: 192px minmax(0,1fr) 220px; min-height:0; }
  aside { background:var(--panel); overflow:auto; padding:20px 14px; }
  .model { border-right:1px solid var(--border); }
  .model button,.change { width:100%; text-align:left; margin:2px 0; }
  .properties { border-left:1px solid var(--border); }
  .properties h3 { margin-top:20px; }
  .properties p,.actions,.coords { margin: 9px 0; }
  .properties .change { display:block; padding:6px 0; }
  .change small { display:block; margin-top:3px; font-size:12px; }
  .link { color:var(--accent); }
  input[type=number],select { width:100%; min-width:0; font:inherit; color:inherit; border:1px solid var(--border); border-radius:6px; padding:7px; background:var(--sheet); }
  footer { border-top:1px solid var(--border); font-size:12px; gap:18px; flex-wrap:wrap; }
  footer span:first-child { margin-right:auto; color:var(--accent); }
  .compact { display:none; }
  @container (max-width: 1200px) {
    main { grid-template-columns:minmax(0,1fr); }
    aside { display:none; }
    aside.open { display:block; position:absolute; z-index:2; inset:0 auto 0 0; width:224px; }
    .properties.open { inset:0 0 0 auto; }
    .compact { display:flex; }
    .snap { display:none; }
    .snap.expanded { display:flex; flex-wrap:wrap; order:1; flex-basis:100%; }
    .crumb { display:none; }
  }
  @container (max-width: 700px) {
    .logo,.divider,footer span:nth-child(2) { display:none; }
    .tools { font-size:12px; }
    header,footer,.tools { padding:6px 8px; gap:3px; }
    h1 { font-size:14px; flex:1 0 100%; }
    header { flex-wrap:wrap; justify-content:space-between; }
    .modes,.layout { margin-left:0; }
    .tools button,.tools label { padding:4px 5px; min-height:44px; }
    .model button,.properties button { min-height:44px; }
    footer { gap:8px; }
  }
  @media print { .editor { display:none; } .printOnly { display:block; } }
  @media (forced-colors:active) { input[type=checkbox] { appearance:auto; } }
</style>
