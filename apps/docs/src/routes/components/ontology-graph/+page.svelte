<script lang="ts">
  import { getContext, tick } from "svelte";
  import { MediaQuery } from "svelte/reactivity";
  import { Palette, ChevronLeft, Moon, Sun, Undo2, ZoomIn, ZoomOut, Maximize } from "@lucide/svelte";
  import { EntityCard, OntologyExplorerShell, DEFAULT_EXPLORER_LABELS } from "@sentropic/design-system-svelte";
  import type { TeachingScene, GraphLanguage } from "@sentropic/diagram-canvas/diagram-render";
  import "@sentropic/design-system-themes/css/ontology-graph.css";
  import { colorMode } from "$lib/color-mode.svelte";
  import { CARD_LABELS_FR, EXPLORER_LABELS_FR } from "$lib/ontology-explorer/labels";
  import Drawing from "$lib/ontology-graph/Drawing.svelte";

  let { data }: { data: { scenes: Record<GraphLanguage, TeachingScene> } } = $props();
  const openThemePicker = getContext<() => void>("docs:openThemePicker");
  let language = $state<GraphLanguage>("en");
  const scene = $derived(data.scenes[language]);
  const fr = $derived(language === "fr");
  const darkOS = new MediaQuery("(prefers-color-scheme: dark)");
  const dark = $derived(colorMode.value === "dark" || (colorMode.value === "auto" && darkOS.current));
  const narrow = new MediaQuery("(max-width: 48rem)");
  const graphTitle = $derived(fr ? "Graphe de l’ontologie" : "Ontology graph");
  const declared = $derived(fr ? "Ontologie déclarée" : "Declared ontology");
  let left = $state(true), right = $state(false);
  let datatypes = $state(true), disjoint = $state(true);
  let selected = $state<string | null | undefined>();
  let history = $state.raw<{id: string | null; trigger: Element | null; action?: string; inDetails: boolean; inIndex: boolean}[]>([]);
  let folded = $state(false);
  let root: HTMLDivElement, viewport: HTMLDivElement, drawing: Drawing;
  let details = $state<HTMLDivElement>();
  let width = $state(0), height = $state(0), zoom = $state<number>();
  const scale = $derived(zoom ?? (width && height ? Math.min(1,width/scene.width,height/scene.height) : 1));
  const item = (id: string) => scene.items.find(i => i.id === id)!;
  const current = $derived(selected === null ? undefined : item(selected ?? scene.initial));
  const context = $derived(current && current.context !== current.id);
  const masked = $derived(current && (
    !datatypes && (scene.symbols.some(s => s.id === current.hit && !s.radius) ||
                   scene.edges.some(e => e.id === current.hit && e.kind === "data")) ? "data" :
    !disjoint && scene.edges.some(e => e.id === current.hit && e.kind === "disjoint") ? "disjoint" : undefined));
  const labels = $derived({
    ...(fr ? EXPLORER_LABELS_FR : DEFAULT_EXPLORER_LABELS),
    navigation: fr ? "Index des classes" : "Class index",
    ungrouped: "Classes",
    shortcuts: {
      toggleLeft: fr ? "[ · Afficher ou masquer l’index" : "[ · Show or hide the index",
      toggleRight: fr ? "] · Afficher ou masquer les détails" : "] · Show or hide details",
      search: fr ? "Ctrl/⌘ K · Rechercher une classe" : "Ctrl/⌘ K · Find a class",
      escape: fr ? "Échap · Effacer la sélection, puis la recherche" : "Esc · Clear selection, then search"
    },
    graph: { lineage: graphTitle, erd: "ERD" },
    inspector: context ? (fr ? "Contexte de l’extrémité" : "Endpoint context") :
      (fr ? "Détails de la sélection" : "Selection details"),
    entities: () => (fr ? "Symboles visibles · " : "Visible symbols · ") + (datatypes ? 7 : 5) +
      (fr ? "   /   Chemins · " : "   /   Paths · ") + (4 + Number(disjoint) + 2*Number(datatypes)),
    noDiagnostics: [!datatypes && (fr ? "Types de données masqués" : "Datatypes hidden"),
      !disjoint && (fr ? "Disjonction masquée" : "Disjointness hidden")].filter(Boolean).join(" · ") || declared
  });

  function pane(side: "left" | "right", collapsed: boolean) {
    if (side === "left") left = collapsed;
    else right = collapsed;
  }
  function disclose(panel: "navigation" | "context", open: boolean) {
    if (!narrow.current) return;
    const button = root.querySelector<HTMLButtonElement>(".st-appShell__" + panel + "Panel .st-appShell__panelDisclosure");
    if (button && button.getAttribute("aria-expanded") !== String(open)) button.click();
  }
  function reveal(id: string) { drawing.reveal(item(id).hit); }

  async function choose(id: string | null, trigger = document.activeElement) {
    if (id !== current?.id) {
      history = [...history, { id: current?.id ?? null, trigger,
        action: trigger?.getAttribute("data-link") ?? undefined,
        inIndex: !!trigger?.closest('[data-explorer-pane="left"]'),
        inDetails: !!trigger?.closest('[data-explorer-pane="right"]') }];
    }
    selected = id;
    folded = false;
    if (!id) return;
    right = false;
    if (narrow.current) {
      disclose("navigation",false);
      disclose("context",true);
    }
    await tick();
    reveal(id);
    if (narrow.current) {
      details?.focus({preventScroll:true});
      details?.scrollIntoView({block:"start"});
    }
  }
  async function back() {
    const entry = history.at(-1);
    if (!entry) return;
    history = history.slice(0,-1);
    selected = entry.id;
    folded = false;
    const { inIndex, inDetails } = entry;
    if (inIndex) left = false;
    right = false;
    disclose("navigation",inIndex);
    disclose("context",inDetails);
    await tick();
    if (entry.action) details?.querySelector<HTMLButtonElement>('[data-link="' + entry.action + '"]')?.focus();
    else if (entry.trigger?.isConnected && (entry.trigger instanceof HTMLElement || entry.trigger instanceof SVGElement)) {
      entry.trigger.focus();
    } else if (inDetails) details?.focus();
    else if (current) drawing.reveal(current.hit,true);
  }
  function reset() {
    history = [];
    selected = scene.initial;
    left = true;
    right = folded = false;
    datatypes = disjoint = true;
    zoom = undefined;
    disclose("navigation",false);
    disclose("context",false);
    viewport.scrollTo(0,0);
  }
  async function resize(next?: number) {
    zoom = next === undefined ? undefined : Math.min(3,Math.max(.25,next));
    await tick();
    if (current) reveal(current.id);
  }
  function shortcut(e: KeyboardEvent) {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") disclose("navigation",true);
    if (e.target instanceof HTMLInputElement) return;
    if (narrow.current && (e.key === "[" || e.key === "]")) {
      const panel = e.key === "[" ? "navigation" : "context";
      root.querySelector<HTMLButtonElement>(".st-appShell__" + panel + "Panel .st-appShell__panelDisclosure")?.click();
    }
  }
</script>

<svelte:head><title>Reading Room · {graphTitle}</title></svelte:head>

{#snippet returnButton()}
  <button class="control" onclick={back} disabled={!history.length}>
    <Undo2 size={15} /> {fr ? "Retour" : "Return"}
  </button>
{/snippet}

<div class="st-ontologyGraph" lang={language} data-color-mode={dark ? "dark" : "light"} bind:this={root} role="presentation" onkeydowncapture={shortcut}>
  <header class="mast">
    <a href="/components/ontology-explorer#reading-room">
      <ChevronLeft size={16}/> Docs
    </a>
    <h1 lang="en">Reading Room</h1>
    <span class="subtitle">{fr ? "Ontologie pédagogique · Sent Tech" : "Teaching ontology · Sent Tech"}</span>
    <div class="languages">
      {#each ["en","fr"] as lang}
        <button lang={lang} aria-current={language === lang ? "true" : undefined} onclick={() => language = lang === "fr" ? "fr" : "en"}>
          {lang === "en" ? "EN" : "FR"}
        </button>
      {/each}
    </div>
    <button aria-label={fr ? "Mode sombre" : "Dark mode"} aria-pressed={dark}
      onclick={() => colorMode.value = dark ? "light" : "dark"}>
      {#if dark}<Sun size={18}/>{:else}<Moon size={18}/>{/if}
    </button>
  </header>
  <div class="strip">
    <div class="stats">
      <span><b>{scene.counts.classes}</b> classes</span>
      <span><b>{scene.counts.object}</b> {fr ? "propriétés d’objet" : "object properties"}</span>
      <span><b>{scene.counts.data}</b> {fr ? "propriétés de données" : "datatype properties"}</span>
      <span><b>{scene.counts.axioms}</b> {fr ? "axiomes" : "axioms"}</span>
    </div>
    <div class="filters">
      <label><input type="checkbox" bind:checked={datatypes}/>{fr ? "Types de données" : "Datatypes"}</label>
      <label><input type="checkbox" bind:checked={disjoint}/>{fr ? "Disjonction" : "Disjointness"}</label>
    </div>
  </div>
  <div class="workspace">
    <OntologyExplorerShell document={scene.source} view="lineage" {labels}
      leftCollapsed={left && !narrow.current} rightCollapsed={right && !narrow.current}
      onPaneCollapseChange={pane}
      selection={current ? {entityId:current.context, occurrence:current.hit} : undefined}
      onSelectionChange={s => choose(s?.entityId ?? null)} onReveal={reveal}>
      {#snippet graphToolbar()}
        <div class="toolbar">
          <h2>{graphTitle}</h2>
          <div class="controls">
            <button class="control" onclick={() => resize(1)}>{fr ? "Lire" : "Read"}</button>
            <button class="control" aria-label={fr ? "Réduire" : "Zoom out"} onclick={() => resize(scale/1.25)}><ZoomOut size={16}/></button>
            <span class="percent">{Math.round(scale*100)}%</span>
            <button class="control" aria-label={fr ? "Agrandir" : "Zoom in"} onclick={() => resize(scale*1.25)}><ZoomIn size={16}/></button>
            <button class="control" onclick={() => resize()}><Maximize size={14}/>{fr ? "Ajuster" : "Fit"}</button>
            <button class="control" onclick={reset}>{fr ? "Réinitialiser" : "Reset"}</button>
          </div>
          {@render returnButton()}
        </div>
      {/snippet}
      {#snippet graph()}
        <div class="canvas">
          <div class="viewport" bind:this={viewport} bind:clientWidth={width} bind:clientHeight={height}>
            <Drawing bind:this={drawing} {scene} {fr} active={current?.hit} data={datatypes} {disjoint} {scale} {choose} />
          </div>
          <div class="key">
            <Drawing legend {scene} {fr} data={datatypes} {disjoint} {scale} {choose}/>
          </div>
          <span class="sr" aria-live="polite">{current?.title ?? ""} {current?.kind ?? ""}</span>
        </div>
      {/snippet}
      {#snippet explorerExtra()}
        <div class="index">
          {#each [true,false] as properties}
            <h2>{properties ? (fr ? "Définitions des propriétés" : "Property definitions") : (fr ? "Énoncés" : "Statements")}</h2>
            <ol>
              {#each scene.statements.filter(s => ["data","object"].includes(s.kind) === properties) as s (s.id)}
                <li><button class="control" aria-current={s.id === current?.id ? "true" : undefined} onclick={e => choose(s.id,e.currentTarget)}>
                  {properties ? item(s.id).title : item(s.id).description}
                </button></li>
              {/each}
            </ol>
          {/each}
          <h2>{declared} · VOWL 2</h2>
          <Drawing legend {scene} {fr} data={datatypes} {disjoint} {scale} {choose}/>
        </div>
      {/snippet}
      {#snippet inspectorExtra()}
        {#if current}
          <div class="details" bind:this={details} tabindex="-1">
            <div class="card">
              <EntityCard model={folded ? {...current.card,collapsed:true,height:current.card.headerHeight} : current.card}
                variant="lineage" labels={{...(fr ? CARD_LABELS_FR : {}), rows: fr ? "Relations" : "Relationships"}}
                onToggleFold={value => folded = value}/>
              {#if !folded}
                <div class="actions">
                  {#each current.actions as action, i (action.target)}
                    <button class="control" data-link={"a" + i} title={action.label}
                      aria-label={(fr ? "Explorer " : "Explore ") + action.label}
                      onclick={e => choose(action.target,e.currentTarget)}>
                      {#if action.showLabel}{action.label}{/if}
                      <span aria-hidden="true">→</span>
                    </button>
                  {/each}
                </div>
              {/if}
            </div>
            {#if masked}
              <p>{masked === "data" ? (fr ? "Types de données masqués" : "Datatypes hidden") :
                (fr ? "Disjonction masquée" : "Disjointness hidden")}</p>
              <button class="control" onclick={() => masked === "data" ? datatypes = true : disjoint = true}>{fr ? "Afficher" : "Show"}</button>
              <button class="control" onclick={() => choose(null)}>{fr ? "Effacer" : "Clear"}</button>
            {/if}
            <h3>Sources</h3>
            <p>{fr ? "Aucune source fournie" : "None supplied"}</p>
            <div class="back">
              {#if history.length}{@render returnButton()}{/if}
              {#if narrow.current}
                <button class="control" onclick={() => { disclose("context",false); viewport.scrollIntoView({block:"center"}); if (current) drawing.reveal(current.hit,true); }}>
                  {fr ? "Revenir au graphe" : "Back to graph"}
                </button>
              {/if}
            </div>
          </div>
        {/if}
      {/snippet}
    </OntologyExplorerShell>
  </div>
  <footer>
    <button class="control" onclick={openThemePicker} aria-haspopup="dialog"
      title={fr ? "Le graphe conserve la palette Sent Tech." : "The graph keeps the Sent Tech palette."}>
      <Palette size={15}/> {fr ? "Thème de la documentation" : "Docs theme"}
    </button>
    <span>VOWL 2 · {fr ? "Sous-ensemble pédagogique" : "Teaching subset"}</span>
    <span>{fr ? "Les propriétés indiquent le domaine et la portée. Aucun individu n’est déclaré." :
      "Properties show domain and range. No individuals are declared."}</span>
    <span>{fr ? "Flèches · Naviguer   Entrée · Inspecter" : "Arrows · Navigate   Enter · Inspect"}</span>
  </footer>
</div>

<style>
  .st-ontologyGraph {
    --paper:var(--st-component-ontologyGraph-defaultFill);
    --line:var(--st-semantic-border-subtle);
    --muted:var(--st-component-ontologyGraph-qualifier);
    --subtle:var(--st-semantic-surface-subtle);
    --accent:var(--st-semantic-text-link);
    display:flex; flex-direction:column; height:100dvh; min-height:640px;
    background:var(--paper); color:var(--st-component-ontologyGraph-text);
    font: 14px/1.4 var(--st-font-sans,system-ui,sans-serif);
  }
  .st-ontologyGraph :global(*) { box-sizing:border-box; }
  .workspace { flex:1; min-height:0; }
  .workspace :global(.st-oe__appShell) { min-height:0; grid-template-columns:minmax(0,1fr); }
  .workspace :global(.st-oe__appShell:not(.st-oe__appShell--rightCollapsed)) { --st-appShell-context-width:22.5rem; }
  .workspace :global(.st-appShell__panelRegion) { height:100%; }
  .workspace :global(.st-oe__appShell *),.workspace :global(.st-oe__appShell) { transition:none; }
  .workspace :global(.st-oe__toolbar) { padding:0; }
  .workspace :global(.st-oe__status) { padding:5px 16px; }
  .workspace :global(.st-oe__help) { padding:5px 16px; }
  .canvas { display:flex; flex-direction:column; height:100%; }
  .viewport { flex:1; display:flex; overflow:auto; min-height:0; background:var(--paper); overscroll-behavior:contain; }
  .key { padding:7px 16px; border-top:1px solid var(--line); }
  .mast,.strip,.stats,.filters,.toolbar,.controls,.languages,.actions,.back,footer,label,button,a {
    display:flex; align-items:center; gap:8px;
  }
  .mast { background:var(--st-semantic-surface-inverse); color:var(--st-semantic-text-inverse); padding:8px 20px; }
  h1 { font-size:1.25rem; font-weight:650; letter-spacing:-.03em; margin:0; }
  .subtitle { border-inline-start:1px solid currentColor; padding-inline-start:15px; margin-inline-start:8px; font-size:.875rem; }
  a,button { border:1px solid transparent; color:inherit; background:none; font:inherit; cursor:pointer;
    padding:0 9px; min-height:36px; border-radius:5px; justify-content:center; }
  .languages { margin-inline-start:auto; gap:2px; }
  .languages button { font-size:.8rem; }
  .mast button:is([aria-pressed="true"],[aria-current="true"]),.mast button:hover,.mast a:hover { background:color-mix(in srgb,currentColor 16%,transparent); }
  .mast button:is([aria-pressed="true"],[aria-current="true"]) { border-color:currentColor; }
  .mast a:focus-visible,.mast button:focus-visible { outline:2px solid currentColor; }
  .strip,.toolbar,footer { justify-content:space-between; flex-wrap:wrap; }
  .strip { background:var(--subtle); border-bottom:1px solid var(--line); padding:4px 24px; }
  .stats,.filters { gap:4px 24px; flex-wrap:wrap; }
  .stats,.filters,.toolbar { font-size:.8125rem; }
  b { font-size:1rem; margin-inline-end:3px; }
  label { cursor:pointer; min-height:36px; }
  input { width:16px; height:16px; margin:0; accent-color:var(--st-component-ontologyGraph-selected); }
  .toolbar { width:100%; padding:3px 12px; }
  h2 { font-size:.9rem; margin:0; }
  .controls { gap:1px; flex-wrap:wrap; }
  .percent { min-width:3em; color:var(--muted); font-variant-numeric:tabular-nums; text-align:center; }
  .control:disabled { color:var(--muted); cursor:default; opacity:.6; }
  .control:hover:not(:disabled),.control[aria-current="true"] { background:var(--st-component-ontologyGraph-classFill); }
  .control:focus-visible { outline:2px solid var(--st-component-ontologyGraph-focus); }
  .details,.index { font-size:.875rem; }
  .index { padding:0 16px 24px; }
  .details { outline-offset:3px; }
  .details:focus-visible { outline:2px solid var(--st-component-ontologyGraph-focus); }
  /* One native action per measured relation, aligned with its row. */
  .card {
    --row:2.5rem;
    --st-component-diagramCard-border:transparent;
    --st-component-diagramErd-accentWidth:0;
    --st-semantic-surface-subtle:transparent;
    margin-block:12px;
    display:grid;
    grid-template-columns:minmax(0,1fr);
  }
  .card :global(.st-entityCard) { grid-area:1/1; inline-size:100%; font-size:inherit; }
  .card :global(.st-entityCard__header),.card :global(.st-entityCard__row) {
    padding-inline:0; block-size:var(--row); border-bottom:1px solid var(--line);
  }
  .card :global(.st-entityCard__header .st-entityCard__title) { font-size:1rem; }
  .card :global(.st-entityCard__kind) { flex-basis:auto; }
  .card :global(.st-entityCard__fold) { flex-basis:2.25rem; min-block-size:2rem; }
  .card :global(.st-entityCard__row) { padding-inline-end:6.75rem; }
  .card :global(.st-entityCard__name) { white-space:normal; }
  .actions { grid-area:1/1; justify-self:end; align-self:end; flex-direction:column; align-items:end; gap:0; z-index:1; }
  .actions button { min-width:2.25rem; height:var(--row); color:var(--accent); }
  .actions span { font-size:1.125rem; }
  .index h2,h3 { font-size:.75rem; text-transform:uppercase; letter-spacing:.06em; color:var(--muted); margin:20px 0 6px; }
  p { margin:0 0 12px; }
  .back button { border-color:var(--line); color:var(--accent); min-height:40px; }
  .index ol { padding:0; margin:0; list-style:none; }
  .index button { width:100%; justify-content:flex-start; text-align:start; }
  .back:empty { display:none; }
  .back { flex-wrap:wrap; margin-top:20px; padding-top:12px; border-top:1px solid var(--line); }
  footer { border-top:1px solid var(--line); background:var(--subtle); color:var(--muted); padding:0 16px; font-size:.75rem; }
  .sr { position:absolute; width:1px; height:1px; overflow:hidden; clip-path:inset(50%); }
  @media (max-width:48rem) {
    .st-ontologyGraph { height:auto; min-height:100dvh; }
    .mast { padding:6px; gap:3px; }
    .mast a { padding:0 3px; gap:2px; }
    .mast button { padding:0 6px; min-width:36px; }
    .subtitle { display:none; }
    h1 { font-size:1.02rem; }
    .strip { padding:8px 12px 2px; gap:4px; }
    .stats { display:grid; grid-template-columns:auto auto; gap:2px 10px; font-size:.75rem; }
    b { font-size:.85rem; }
    .filters { gap:2px 14px; }
    .toolbar { padding:4px 10px; gap:0; }
    .controls { order:3; width:100%; justify-content:space-between; }
    .controls button { padding:0 5px; }
    .control { min-height:40px; }
    .workspace :global(.st-appShell__main) { flex:auto; }
    .workspace :global(.st-appShell__panelRegion) { height:auto; }
    .workspace :global(.st-appShell__panelRegion:not(.st-appShell__panelRegion--collapsed)) { max-block-size:none; }
    .workspace :global(.st-oe__paneHeader) { display:none; }
    .workspace :global(.st-oe__graphBody) { flex:auto; }
    .canvas { height:auto; }
    .viewport { flex:none; height:clamp(15rem,75vw,26rem); }
    .key { padding:8px 12px; }
    footer { gap:4px; }
  }
</style>
