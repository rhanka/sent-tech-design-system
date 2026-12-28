<script lang="ts">
  import { untrack } from "svelte";
  import { ContentSwitcher, Select } from "@sentropic/design-system-svelte";
  import { DiagramView, type DiagramViewProps } from "@sentropic/design-system-svelte/diagram-view";
  import { viewExamples, viewNotations } from "@sentropic/diagram-canvas/views/examples";
  import type { NotationId } from "@sentropic/diagram-canvas/views";
  import "@sentropic/diagram-canvas/views/host.css";
  import { framework, FRAMEWORKS } from "$lib/framework.svelte";
  import { locale } from "$lib/locale.svelte";
  import { mountView, type ViewFramework } from "./mount";
  import { libraryDemo } from "./editing";

  const fr = $derived(locale.value === "fr");
  const tabs = [...FRAMEWORKS, { id: "preact", label: "Preact" }] as const;
  // Preact is local to this gallery. The other tabs follow the site header.
  let active = $derived<ViewFramework>(framework.value);
  function choose(name: string) {
    if (name === "preact") active = name;
    else {
      const item = FRAMEWORKS.find(f => f.id === name);
      if (item) active = framework.value = item.id;
    }
  }
  let example = $state("workflow");
  const editable = $derived(example === "library" || example === "publishing");
  // Choose the authored language when opening an example. A live locale
  // switch translates the controls without replacing its project or storage.
  const demos = new Map<string, ReturnType<typeof libraryDemo>>();
  let preferred = $state<NotationId>("atlas");
  const current = $derived(viewExamples.find(f => f.id === example)!);
  const choices = $derived(viewNotations(editable ? "architecture" : current.layout));
  const notation = $derived(choices.includes(preferred) ? preferred : "atlas");
  const names = { atlas: "Atlas", archimate: "ArchiMate", simple: "Simple", bpmn: "BPMN" };
  let action = $state("");
  const props = $derived.by<DiagramViewProps>(() => {
    if (example === "library" || example === "publishing") {
      void active;
      const french = untrack(() => fr);
      const key = example + (french ? "-fr" : "-en");
      const demo = demos.get(key) ?? libraryDemo(example === "publishing", french);
      demos.set(key, demo);
      return demo();
    }
    return {
      scene: current.graph, title: current.title, layout: current.layout, label: current.label,
      notation, locale: locale.value, prefix: "gallery-",
      onSelect: id => action = (fr ? "Sélection · " : "Selected · ") + id,
      onNavigate: id => action = (fr ? "Appel · " : "Call · ") + id,
      onCollapsedChange: ids => action = (fr ? "Groupes repliés · " : "Collapsed groups · ") + ids.length,
    };
  });

  let host = $state<HTMLDivElement>();
  let mounted = $state.raw<Awaited<ReturnType<typeof mountView>>>();
  let failure = $state("");
  $effect(() => {
    const target = host, name = active, input = props;
    action = failure = "";
    if (!target || name === "svelte") return;
    const mount = document.createElement("div");
    target.append(mount);
    let stale = false;
    mountView(name, mount, input).then(view => {
      if (stale) view.destroy();
      else mounted = view;
    }).catch(error => {
      if (!stale) failure = String(error);
    });
    return () => {
      stale = true;
      mounted?.destroy();
      mounted = undefined;
      mount.remove();
    };
  });

  $effect(() => {
    if (editable) mounted?.setLocale(locale.value);
  });

  const sample = $derived.by(() => {
    if (editable) {
      const setup = `import { DiagramView, type ViewEditingCapability } from "@sentropic/design-system-${active}/diagram-view";
import { sourceForView } from "@sentropic/diagram-canvas/views/host";
import "@sentropic/diagram-canvas/views/host.css";
import { binding } from "./project";

const scene = sourceForView(binding.project, binding.activeViewId);
const editing: ViewEditingCapability = {
  enabled: true, binding,
  load: async profile => (await import("@sentropic/diagram-canvas/editor/controller")).bundle(profile)
};`;
      const attrs = `prefix="library-" locale="${locale.value}" title="${props.title}"`;
      if (active === "angular") return `${setup}
import { Component } from "@angular/core";
@Component({
  imports: [DiagramView],
  template: '<st-diagram-view [scene]="scene" [editing]="editing" ${attrs} />'
})
export class Example { scene = scene; editing = editing; }`;
      if (active === "vue") return `<script setup lang="ts">
${setup}
<\/script>
<template><DiagramView :scene="scene" :editing="editing" ${attrs} /></template>`;
      if (active === "svelte") return `<script lang="ts">
${setup}
<\/script>
<DiagramView {scene} {editing} ${attrs} />`;
      return `${setup}
export function Example() {
  return <DiagramView scene={scene} editing={editing} ${attrs} />;
}`;
    }
    const imports = `import { DiagramView } from "@sentropic/design-system-${active}/diagram-view";
import { viewExamples } from "@sentropic/diagram-canvas/views/examples";
import "@sentropic/diagram-canvas/views/host.css";`;
    const data = `const { graph, layout, title, label } = viewExamples.find(f => f.id === "${example}")!;`;
    const common = `prefix="example-" notation="${notation}" locale="${locale.value}"`;
    if (active === "angular") return `${imports}
import { Component } from "@angular/core";
${data}
@Component({
  imports: [DiagramView],
  template: '<st-diagram-view [scene]="graph" [layout]="layout" [title]="title" [label]="label" ${common} />'
})
export class Example {
  graph = graph;
  layout = layout;
  title = title;
  label = label;
}`;
    if (active === "vue") return `<script setup lang="ts">
${imports}
${data}
<\/script>
<template>
  <DiagramView :scene="graph" :layout="layout" :title="title" :label="label" ${common} />
</template>`;
    if (active === "svelte") return `<script lang="ts">
${imports}
${data}
<\/script>
<DiagramView scene={graph} {layout} {title} {label} ${common} />`;
    return `${imports}
${data}
export function Example() {
  return <DiagramView scene={graph} layout={layout} title={title} label={label} ${common} />;
}`;
  });
</script>

<svelte:head><title>DiagramView · Sentropic</title></svelte:head>

<article class="docs-page">
  <section class="docs-hero">
    <p class="docs-hero-kicker">{fr ? "Composant · Diagrammes" : "Component · Diagrams"}</p>
    <h1>DiagramView</h1>
    <p>{fr
      ? "Choisissez un exemple, puis changez la notation pour voir comment les mêmes données se lisent dans chaque représentation."
      : "Choose an example and switch notation to see how each representation conveys the same data."}</p>
  </section>
  <div class="choices">
    <Select label={fr ? "Exemple" : "Example"} bind:value={example}>
      <option value="library">{fr ? "Bibliothèque · Modifier avec Atlas" : "Library · Edit with Atlas"}</option>
      <option value="publishing">{fr ? "Publications · Modifier avec ArchiMate" : "Publishing · Edit with ArchiMate"}</option>
      {#each viewExamples as item}
        <option value={item.id}>{item.title}</option>
      {/each}
    </Select>
    {#if !editable}<Select label="Notation" value={notation} onchange={event => preferred = event.currentTarget.value as NotationId}>
      {#each choices as id}<option value={id}>{names[id]}</option>{/each}
    </Select>{/if}
  </div>
  <section class="example" aria-label={props.title}>
    <ContentSwitcher size="sm" label="Framework" items={tabs.map(f => ({ value: f.id, label: f.label }))}
      value={active} onchange={choose} />
    <div class="preview" role="tabpanel" aria-label={active}>
      {#if active === "svelte"}
        <DiagramView {...props} locale={locale.value} />
      {:else}
        <div bind:this={host}></div>
      {/if}
      {#if failure}<p role="alert">{failure}</p>{/if}
      {#if !editable}<output>{action}</output>{/if}
    </div>
    <details>
      <summary>{fr ? "Voir le code" : "View code"} ({tabs.find(t => t.id === active)?.label})</summary>
      <pre><code>{sample}</code></pre>
    </details>
  </section>

  <h2>{fr ? "Modifier un dessin" : "Edit a drawing"}</h2>
  <p>{fr
    ? "Choisissez Bibliothèque ou Publications, puis Modifier. Sélectionnez une carte pour la renommer, changer son type ou la déplacer avec Maj et les flèches. Appuyez sur C et choisissez deux extrémités pour les relier. Enregistrer conserve le dessin pendant votre visite. Si vous avez des modifications en attente, Terminer vous permet de les enregistrer, de les abandonner ou de continuer."
    : "Choose Library or Publishing, then Edit. Select a card to rename it, change its type or move it with Shift and the arrow keys. Press C and choose two ends to connect them. Save keeps the drawing for this visit. If you have unsaved changes, Done lets you save, discard or keep editing."}</p>
  <h2>{fr ? "Explorer le dessin" : "Explore the drawing"}</h2>
  <p>{fr
    ? "Tab atteint les cartes et leurs commandes. Entrée ou Espace active la sélection, le repli ou l’appel. Utilisez + et − pour zoomer, les flèches pour déplacer la vue, 0 pour ajuster et 1 pour afficher à 100 %."
    : "Tab to cards and controls. Enter or Space selects a card, folds a group or follows a call. Use + and − to zoom, arrows to pan, 0 to fit and 1 for 100%."}</p>
  <h2>{fr ? "Intégration" : "Integration"}</h2>
  <p>{fr
    ? "Chargez le thème et les styles de Button. Pour l’édition, ajoutez les styles de Icon, IconButton, Tooltip, Input et Select. Donnez à chaque vue un prefix unique, identique sur le serveur et le client. La propriété scene accepte un graphe, un document avec sa vue facultative, du XML BPMN ou le résultat de readBpmn. Atlas est la notation par défaut d’un graphe. Le profil d’un document peut définir une autre notation. BPMN est réservé aux processus et aux collaborations en lecture seule."
    : "Load the theme and Button styles. For editing, also include the Icon, IconButton, Tooltip, Input and Select styles. Give each view a unique prefix that stays the same on server and client. The scene prop accepts a graph, a document with an optional view, BPMN XML or the result of readBpmn. A plain graph defaults to Atlas. A document profile can specify a different notation. BPMN is available for read-only processes and collaborations."}</p>
  <p>{fr
    ? "Pour piloter la vue, passez collapsed et selected puis appliquez les valeurs reçues par onCollapsedChange et onSelect. Omettez ces propriétés pour laisser la vue gérer son état. Vérifiez l’identifiant transmis à onNavigate dans votre liste de processus autorisés. Les libellés générés suivent locale et les substitutions de labels."
    : "To control the view, pass collapsed and selected and apply values from onCollapsedChange and onSelect. Omit these props to keep state local. Check the id from onNavigate against your allowed processes. Generated labels follow locale and the overrides in labels."}</p>
</article>

<style>
  .choices { display: flex; flex-wrap: wrap; gap: var(--st-spacing-4, 1rem); margin-block: 1rem }
  .choices :global(.st-field) { min-width: 0; flex: 1 1 14rem }
  .choices :global(select) { min-width: 0; min-height: 44px; width: 100% }
  .example { min-width: 0; border: 1px solid var(--st-semantic-border-subtle); padding: 1rem }
  .example :global(.st-contentSwitcher) { max-width: 100%; flex-wrap: wrap; box-sizing: border-box }
  .example :global(.st-contentSwitcher--sm .st-contentSwitcher__option) { min-height: 44px }
  .preview { margin-block: 1rem }
  output { display: block; min-height: 1.5em; margin-top: 0.5rem }
  summary { cursor: pointer }
  pre { overflow: auto; padding: 1rem; background: var(--st-semantic-surface-subtle) }
</style>
