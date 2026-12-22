<script lang="ts">
  import { onMount, tick } from "svelte";
  import {
    assignmentIssue, ports, assignment, batch, box, editorProject, dock, library, legacy, occurrenceIds, selectionFor, typeOf, membership, nameOf as occurrenceName, openEditor, sides,
    snapDefaults, type Batch, type Dock, type Editor, type EditorBinding, type EditorStorage, type Gesture, type OccurrenceRef,
    type Preview, type ProposalPort, type Snap,
  } from "@sentropic/diagram-canvas/editor";
  import Button from "../Button.svelte";
  import Icon from "../Icon.svelte";
  import PanelStack from "../PanelStack.svelte";
  import PanelSection from "../PanelSection.svelte";
  import Palette from "./Palette.svelte";
  import Reader from "./Reader.svelte";
  import Viewport from "./Viewport.svelte";

  let { storage, binding, ask, ready, proposalNote }: {
    binding?: EditorBinding;
    storage?: EditorStorage;
    proposalNote?: string;
    ask?: (snapshot: ReturnType<ProposalPort["read"]>, opId: string) => Batch | Promise<Batch>;
    ready?: (port: ProposalPort) => void;
  } = $props();
  let editor = $state.raw<Editor>();
  let snapshot = $state.raw<ReturnType<ProposalPort["read"]>>();
  let requested = $state(false);
  let preview = $state.raw<Preview>();
  let explicit = $state(false);
  let targetSide = $state<Dock['side']>('west'), targetPort = $state('');
  let preferred = $state<OccurrenceRef>(library);
  let mode = $state<"View" | "Edit">("Edit");
  let snapOpen = $state(false);
  let connecting = $state(false), busy = $state(false), saving = $state(false), waiting = $state(false);
  let source = $state<Dock>(), message = $state(""), error = $state("");
  const pane = $props.id();
  let palette = $state<Palette>();
  let addButton = $state<HTMLButtonElement>();
  let drawer = $state<"model" | "palette" | "properties" | "">("");
  let snap = $state<Snap>({...snapDefaults});
  let surface = $state<Viewport>();
  const initial = $derived.by(() => {
    try { return { project: editorProject(binding) }; }
    catch (reason) { return { error: "Could not open host drawing. " + String(reason) }; }
  });
  const readable = $derived(snapshot?.project ?? initial.project);
  const project = $derived(readable!);
  const documentTitle = $derived(legacy(project) ? "Loan exchange" : project.document.documentId);
  const viewTitle = $derived(legacy(project) ? "Business Actor Co-operation" : project.view.viewId);
  const editable = $derived(mode === "Edit" && !preview && !saving);
  const ids = $derived(occurrenceIds(project));
  const selected = $derived(selectionFor(project,preferred));
  const pinned = $derived(selected && project.placement.locks[selected]);
  const locks = $derived(Object.values(project.placement.locks));
  const relations = $derived(Object.values(project.view.relationOccurrences));
  const modes = ["View","Edit"] as const;
  const axes = ["x","y"] as const;
  const targets = $derived(source ? ids.filter(id => !assignmentIssue(project,source!.occurrence,id)) : []);
  const toggles = ["grid","guides","magnets","adopt"] as const;
  const labels = { grid:"Grid", guides:"Guides", magnets:"Magnets", adopt:"Adopt container" };
  const uid = () => crypto.randomUUID();
  const point = (p: { x:number; y:number }) => p.x + ", " + p.y;
  const kind = (id: OccurrenceRef) => typeOf(project,id);
  const nameOf = (id: OccurrenceRef) => occurrenceName(id,project);
  const type = (id: OccurrenceRef) => project.document.relations[project.view.relationOccurrences[id]!.relation]!.type;

  function propose(request: Batch, fromAsk = false) {
    if (!editor || busy || saving || preview || mode !== "Edit") return { status:"refused" as const, message:"Editor busy or read-only" };
    const result = editor.agent.propose(request);
    if (result.status === "preview") {
      cancel();
      requested = fromAsk;
      preview = result;
      drawer = "properties";
      message = "Review before saving";
    } else message = result.status === "accepted" ? "Already saved" : result.message;
    return result;
  }

  onMount(() => {
    let disposed = false;
    if (storage && initial.project) openEditor(storage,binding).then(session => {
      if (disposed) return;
      editor = session;
      snapshot = editor.agent.read();
      ready?.({ read: session.agent.read, propose });
    }).catch(reason => error = "Could not open saved drawing. " + String(reason));
    return () => { disposed = true; editor = undefined; };
  });

  async function add() {
    if (drawer==="palette") return cancel();
    cancel();
    drawer="palette";
    await tick();
    palette?.focus();
  }
  function cancel() {
    if (drawer==="palette") {
      palette?.reset();
      drawer="";
      addButton?.focus();
    }
    snapOpen = false;
    surface?.cancel();
    if (connecting) explicit = false;
    source = undefined;
    targetSide = "west";
    targetPort = "";
    connecting = false;
    message = "";
  }
  function select(id: OccurrenceRef) {
    explicit = true;
    preferred = id;
    message = "";
  }
  function showPane(next: "model" | "palette" | "properties" | "") {
    if (drawer==="palette") palette?.reset();
    if (next==="palette") cancel();
    drawer=next;
  }
  function assign(id?: OccurrenceRef) {
    if (!editable || busy) return;
    if (connecting) return cancel();
    if (drawer==="palette") cancel();
    connecting = true;
    message = "";
    if (id) attach(dock(id,"east"));
  }
  function endpoint(id: OccurrenceRef, side: Dock["side"], name: string) {
    const port = name as keyof typeof ports;
    return name ? { ...dock(id,side,ports[port]), port } : dock(id,side);
  }
  function choose(id: OccurrenceRef) {
    if (connecting) attach(source ? endpoint(id,targetSide,targetPort) : dock(id,"east"));
    else select(id);
    drawer = "";
    surface?.reveal(id);
  }
  function attach(end: Dock) {
    if (!editable) return;
    if (!source) { source = end; select(end.occurrence); return; }
    const from = source;
    const issue = assignmentIssue(project, from.occurrence, end.occurrence);
    if (issue) { message = issue; return; }
    cancel();
    void save(assignment(from,end));
  }
  async function save(action: Gesture | "undo" | "redo" | "accept") {
    if (!editor || busy || saving || mode !== "Edit" || (preview && action !== "accept")) return;
    saving = true;
    cancel();
    await tick();
    try {
      const result = action === "accept" ? await editor.accept(preview!.review) : await editor.edit(uid(),action);
      if (!editor) return;
      snapshot = editor.agent.read();
      if (result.status !== "refused") {
        preview = undefined;
        drawer = "";
      }
      message = result.status === "accepted" ? (action === "accept" ? "Proposal accepted" : "Changes saved") : result.message;
    } finally { saving = false; }
  }
  function reject() {
    if (saving || !preview) return;
    editor?.reject(preview.review.proposalId);
    preview = undefined;
    drawer = "";
    message = "Rejected · drawing unchanged";
  }
  async function request() {
    if (!ask || !editor) return;
    waiting = true;
    try { propose(await ask(editor.agent.read(),uid()),true); }
    catch (reason) { message = String(reason); }
    finally { waiting = false; }
  }
  function changeSource(side: string, port: string) {
    if (source) source = endpoint(source.occurrence, side as Dock["side"], port);
  }
  function layout() {
    if (snapshot) propose(batch(snapshot.base,uid(),[{ op:"layout",scope:"view",respectPins:true }],project));
  }
  function coordinates(e: SubmitEvent) {
    e.preventDefault();
    if (!selected) return;
    const fields = new FormData(e.currentTarget as HTMLFormElement);
    const point = { x:Number(fields.get("x")), y:Number(fields.get("y")) };
    const r = box(project,selected);
    const centre = { x:point.x+r.width/2, y:point.y+r.height/2 };
    void save({ op:"move", target:selected, point, member:membership(project,selected,point,centre,snap.adopt) });
  }
  // The listener belongs to this editor only. Native controls keep their own shortcuts.
  function shortcuts(node: HTMLElement) {
    node.addEventListener("keydown",shortcut);
    return { destroy: () => node.removeEventListener("keydown",shortcut) };
  }
  function shortcut(e: KeyboardEvent) {
    if (e.key==="Escape" && !e.isComposing && drawer==="palette") {
      e.preventDefault();
      return cancel();
    }
    if (e.key==="Escape" && !e.isComposing && connecting) return cancel();
    if (e.isComposing || (e.target as Element).matches("input,select,textarea,[contenteditable]")) return;
    if (e.key==="Insert" && editable && !busy) { e.preventDefault(); void add(); }
    if (!e.ctrlKey && !e.metaKey && !e.altKey && !e.repeat && e.key.toLowerCase()==="c") {
      const target = e.target as HTMLElement;
      if (target.closest(".palette")) return;
      const focused = target.dataset.node as OccurrenceRef | undefined;
      if (connecting && focused) {
        if (editable && !busy) choose(focused);
      } else assign(focused ?? (explicit ? selected : undefined));
    }
    if (e.key==="Escape") {
      if (busy || connecting || snapOpen) cancel();
      else if (preview) reject();
      else drawer = "";
    }
    if (editable && (e.metaKey || e.ctrlKey) && ["z","y"].includes(e.key.toLowerCase())) {
      e.preventDefault();
      void save(e.shiftKey || e.key.toLowerCase()==="y" ? "redo" : "undo");
    }
  }
</script>

{#if initial.error || error}<p role="alert">{initial.error || error}</p>{/if}
{#if readable}<div class:printOnly={!!editor}><Reader project={readable} live={!editor && (!storage || !!error)}/></div>{/if}
{#if editor && snapshot}
  <section class="editor" aria-label="Diagram editor" use:shortcuts>
    <header>
      <span class="logo"><Icon name="network" size={22}/></span>
      <span class="crumb">{documentTitle} <Icon name="chevron-right" size={14}/></span>
      <h1>{viewTitle}</h1>
      <div class="modes">
        {#each modes as choice}
          <button disabled={saving || busy || !!preview} aria-pressed={mode===choice} onclick={() => { cancel(); mode=choice; }}>{choice}</button>
        {/each}
      </div>
      {#if ask && mode==="Edit"}
        <Button icon="sparkles" title="Preview a proposal to complete the assignment and tidy this view" size="sm" disabled={!editable || waiting || busy} onclick={request}>{waiting?"Asking…":"Ask Astra"}</Button>
      {/if}
    </header>
    <div class="tools">
      <button aria-expanded={drawer==="model"} onclick={() => showPane(drawer==="model"?"":"model")}>Model</button>
      {#if mode==="Edit"}
        <button aria-pressed={!connecting && drawer!=="palette"} disabled={!editable} onclick={cancel}>Select</button>
        <button aria-pressed={connecting} disabled={!editable || busy} title="Assign (C)" onclick={() => assign(explicit ? selected : undefined)}>
          <Icon name="link" size={16}/> Assign
        </button>
        <button title="Add (Insert)" bind:this={addButton} aria-expanded={drawer==="palette"} disabled={!editable || busy} onclick={add}>
          <span aria-hidden="true">＋</span> Add
        </button>
        <span class="divider"></span>
        {#each ["undo","redo"] as action}
          <button disabled={!editable || busy || !(action==="undo"?snapshot.canUndo:snapshot.canRedo)}
            onclick={() => save(action==="undo"?"undo":"redo")}>
            <span class:flip={action==="redo"}><Icon name="rotate-ccw" size={15}/></span>{action==="undo"?"Undo":"Redo"}
          </button>
        {/each}
        <span class="divider"></span>
        <button class="compact" aria-expanded={snapOpen} onclick={() => snapOpen=!snapOpen}>Snap <Icon name="chevron-down" size={14}/></button>
        <div class="snap" class:expanded={snapOpen}>
        {#each toggles.filter(key => key!=="adopt" || legacy(project)) as key}
          <label><input type="checkbox" role="switch" bind:checked={snap[key]} disabled={!editable}/>{labels[key]}</label>
        {/each}
        <button title="Restore snapping defaults" disabled={!editable} onclick={() => snap={...snapDefaults}}>Reset</button>
        </div>
        <button class="layout" disabled={!editable || busy} onclick={layout}>
          <Icon name="layout-grid" size={15}/> Auto-layout
        </button>
      {/if}
      <button class="compact" onclick={() => showPane(drawer==="properties"?"":"properties")}>Properties</button>
    </div>
    <main class:expanded={drawer==="model" || drawer==="palette"}>
      <aside class="model" class:open={drawer==="model" || drawer==="palette"}>
        <PanelStack label="Drawing tools" expanded={drawer==="model" || drawer==="palette" ? pane+drawer : null}
          onExpandedChange={id => showPane(id===pane+"model"?"model":id?"palette":"")}>
          {#if mode==="Edit" && !preview}
            <PanelSection id={pane+"palette"} label="Palette">
              <Palette bind:this={palette} announce={text => message=text}/>
            </PanelSection>
          {/if}
          <PanelSection id={pane+"model"} label="In this model">
        {#each [...new Set(ids.map(kind))] as group}
          <h3>{group}</h3>
          {#each ids.filter(id => kind(id)===group) as id}
            <button aria-pressed={selected===id} onclick={() => choose(id)}>
              <Icon name={group==="Business Actor"?"user-round":group==="Business Role"?"shield-check":group==="Business Interaction"?"handshake":"users"} size={16}/>
              {nameOf(id)}
              {#if project.placement.locks[id]}<Icon name="map-pin" size={14}/>{/if}
            </button>
          {/each}
        {/each}
          </PanelSection>
        </PanelStack>
      </aside>
      <Viewport bind:this={surface} {project} candidate={preview?.candidate} {selected} {editable} {connecting} {source}
        {snap} {select} edit={save} {attach} {choose} abort={cancel} miss={() => message=""} bind:busy/>
      <aside class="properties" class:open={drawer==="properties"}>
        {#if preview}
          <h2><Icon name="sparkles"/> Review changes</h2>
          {#if requested && proposalNote}<p>{proposalNote}</p>{/if}
          <h3>Model</h3>
          {#each preview.added as id}
            {@const edge = preview.candidate.constraints.glue[id]}
            <p>+ Assignment</p>
            <p>{nameOf(edge.source.occurrence)} · {edge.source.side} {edge.source.port ?? edge.source.fraction}<br/>
              → {nameOf(edge.target.occurrence)} · {edge.target.side} {edge.target.port ?? edge.target.fraction}</p>
          {:else}<p>Unchanged</p>{/each}
          <h3>Placement</h3>
          {#each preview.moved as change}
            <button class="change" onclick={() => surface?.reveal(change.id)}>{nameOf(change.id)}
              <small>{point(change.from)} → {point(change.to)}</small>
            </button>
          {:else}<p>Unchanged</p>{/each}
          <p>{preview.rerouted.length} routes updated</p>
          {#each locks as lock}
            <p><Icon name="map-pin" size={15}/> {nameOf(lock.occurrence)} stays at {point(lock)}</p>
          {/each}
          <div class="actions">
            <Button size="sm" variant="secondary" disabled={saving} onclick={reject}>Reject</Button>
            <Button size="sm" disabled={saving} onclick={() => save("accept")}>Accept</Button>
          </div>
        {:else}
          <h2><Icon name="settings" size={17}/> Properties</h2>
          {#if selected}
          <h3>{kind(selected)}</h3>
          <strong>{nameOf(selected)}</strong>
          {#if connecting}
            <h3>Assignment</h3>
            <p>{message || (source?"Choose a target for "+nameOf(source.occurrence):"Choose a source in the model or drawing.")}</p>
            {#if source}
              <label>Source side <select value={source.side} onchange={e => changeSource(e.currentTarget.value,"")}>
                {#each sides as side}<option>{side}</option>{/each}
              </select></label>
              <label>Source port <select value={source.port ?? ""} onchange={e => source && changeSource(source.side,e.currentTarget.value)}>
                <option value="">Midpoint</option>
                {#each Object.keys(ports) as port}<option>{port}</option>{/each}
              </select></label>
              <label>Target side <select bind:value={targetSide}>
                {#each sides as side}<option>{side}</option>{/each}
              </select></label>
              <label>Target port <select bind:value={targetPort}>
                <option value="">Midpoint</option>
                {#each Object.keys(ports) as port}<option>{port}</option>{/each}
              </select></label>
              <h3>Allowed targets</h3>
              {#each targets as id}
                <button class="change" onclick={() => choose(id)}>→ {nameOf(id)}</button>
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
              {#if editable}<button class="link" onclick={() => selected && save({op:"unpin",target:selected})}>Unpin</button>{/if}
            {:else}<p>Free to move</p>{/if}
            {#if legacy(project)}
              <h3>Container</h3>
              <p>{project.constraints.members.includes(selected)?"Dispatch desk":"Canvas"}</p>
            {/if}
          {/if}
          <h3>Relationships</h3>
          {#each relations.filter(r => r.endpoints.some(end => end.occurrence===selected)) as r}
            {@const edge = project.constraints.glue[r.id]}
            {@const outgoing = selected===edge.source.occurrence}
            {@const other = outgoing ? edge.target : edge.source}
            <button class="change" onclick={() => choose(other.occurrence)}>{outgoing?"→":"←"} {nameOf(other.occurrence)}
              <small>{type(r.id)} · {outgoing?edge.source.side:edge.target.side}</small></button>
          {:else}<p>No relationships</p>{/each}
          {:else}<p>No cards in this view.</p>{/if}
        {/if}
      </aside>
    </main>
    <footer>
      <span role="status">{saving?"Saving…":message || (connecting?(source?"Choose a target for "+nameOf(source.occurrence):"Choose a source"): (editable?"Drag a card to pin it":"View only"))}</span>
      <span>{relations.length} relationships</span><span>{locks.length} pinned</span>
      <span><Icon name="check-circle-2" size={15}/> {saving ? "Pending" : snapshot.sequence ? "Saved" : "Ready"}</span>
    </footer>
  </section>
{/if}

<style>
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
  main { display:grid; position:relative; grid-template-columns:minmax(0,1fr) 220px; min-height:0; }
  main.expanded { grid-template-columns:268px minmax(0,1fr) 220px; }
  aside { background:var(--panel); overflow:auto; padding:20px 14px; }
  .model { display:none; border-right:1px solid var(--border); padding:0 8px; overflow:hidden; }
  .model.open { display:block; }
  .model button,.change { width:100%; text-align:left; margin:2px 0; }
  .properties { border-left:1px solid var(--border); }
  .properties h3 { margin-top:20px; }
  .properties label { margin-block:6px; }
  .properties p,.actions,.coords { margin: 9px 0; }
  .properties .change { display:block; padding:6px 0; }
  .change small { display:block; margin-top:3px; font-size:12px; }
  .link { color:var(--accent); }
  input[type=number],select { width:100%; min-width:0; font:inherit; color:inherit; border:1px solid var(--border); border-radius:6px; padding:7px; background:var(--sheet); }
  footer { border-top:1px solid var(--border); font-size:12px; gap:18px; flex-wrap:wrap; }
  footer span:first-child { margin-right:auto; color:var(--accent); }
  .compact { display:none; }
  @container (max-width: 1200px) {
    main, main.expanded { grid-template-columns:minmax(0,1fr); }
    aside { display:none; }
    aside.open { display:block; position:absolute; z-index:2; inset:0 auto 0 0; width:268px; }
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
