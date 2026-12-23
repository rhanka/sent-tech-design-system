<script lang="ts">
  import { browserDossierStorage, CodeSnippet, DecisionDossier, KpiCard, Switch } from "@sentropic/design-system-svelte";
  import { sampleDossier } from "$lib/decision-dossier/sample";
  import { locale } from "$lib/locale.svelte";

  const fr = $derived(locale.value === "fr");
  const storage = browserDossierStorage();
  let readOnly = $state(false);
  let received = $state(0);

  const usage = `<script>
  import { browserDossierStorage, DecisionDossier, KpiCard } from "@sentropic/design-system-svelte";
  let { dossier, send } = $props();
<\/script>

<DecisionDossier
  document={dossier}
  storage={browserDossierStorage()}
  components={{ KpiCard }}
  onAnswer={({ answer, yaml }) => send(answer, yaml)}
/>`;
  const format = `const dossier = {
  ref: "decision:journal", cursor: "tour:1",
  title: "Où conserver le journal ?",
  context: { body: "…", visuals: [{ id: "map", kind: "diagram", title: "…", scene }] },
  questions: [{
    id: "stockage", question: "Où écrire les événements ?",
    visuals: [{ id: "cost", kind: "chart", title: "…", chart: "bar", props: { data } }],
    options: [
      { id: "objet", label: "Stockage objet",
        visuals: [{ id: "shot", kind: "image", src: "/console.png", alt: "…" }] },
      { id: "base", label: "Base actuelle" }
    ],
    recommendedOptionId: "objet"
  }],
  annexes: [{ id: "kpi", title: "…",
    visuals: [{ id: "live", kind: "component", name: "KpiCard", props: { label: "…", value: 5.5 } }] }]
};`;
  const headless = `import { createDecisionDossierController } from "@sentropic/diagram-canvas/decision-dossier";

const controller = createDecisionDossierController({ document: dossier, storage, onAnswer });
controller.subscribe((state) => render(state));
controller.choose("stockage", "base");
controller.setComment("stockage", "…");
controller.yaml();`;
</script>

<div class="docs-page">
  <section class="docs-hero">
    <p class="docs-hero-kicker">DecisionDossier</p>
    <p>{fr
      ? "Un dossier que l’on lit puis auquel on répond : un choix et un commentaire par question, un commentaire général, et une seule réponse YAML à copier. L’exemple est fictif."
      : "A dossier to read and answer: one choice and one comment per question, one general comment, and a single YAML answer to copy. The example is made up and written in French."}</p>
  </section>

  <div class="dossier-controls">
    <Switch label={fr ? "Lecture seule" : "Read only"} checked={readOnly} onchange={(event) => (readOnly = event.currentTarget.checked)} />
    {#if received > 0}<p>{fr ? `Réponses reçues par la page : ${received}` : `Answers received by the page: ${received}`}</p>{/if}
  </div>
  <DecisionDossier
    document={sampleDossier}
    {readOnly}
    {storage}
    components={{ KpiCard }}
    headingLevel={2}
    onAnswer={() => (received += 1)}
  />

  <section class="docs-section">
    <h2>Svelte</h2>
    <CodeSnippet code={usage} language="svelte" />
    <h2>{fr ? "Le document" : "The document"}</h2>
    <p>{fr
      ? "La structure est obligatoire : une structure invalide affiche la liste des erreurs. Les longueurs conseillées ne bloquent jamais."
      : "The structure is mandatory: an invalid one shows the list of its issues. Advised lengths never block."}</p>
    <p>{fr
      ? "Ce format n’est pas celui de l’élément st-decision-dossier, qui lit un document Focus organisé en sections. L’un ne remplace pas l’autre, et aucune conversion n’existe encore."
      : "This is not the format of the st-decision-dossier element, which reads a Focus document made of sections. Neither replaces the other, and no conversion exists yet."}</p>
    <CodeSnippet code={format} language="js" />
    <h2>{fr ? "Les visuels" : "Visuals"}</h2>
    <p>{fr
      ? "Le contexte, les questions, les options et les annexes acceptent la même liste de visuels."
      : "The context, the questions, the options and the annexes take the same list of visuals."}</p>
    <ul>
      <li><code>diagram</code> · {fr ? "scène Diagram Core, dessinée par le moteur. Seules les zones qui contiennent des cartes se replient." : "Diagram Core scene, painted by the engine. Only zones that contain cards fold."}</li>
      <li><code>chart</code> · <code>area</code>, <code>bar</code>, <code>donut</code>, <code>line</code>, <code>stacked-bar</code>. {fr ? "La propriété charts en ajoute." : "The charts prop adds more."}</li>
      <li><code>image</code> · {fr ? "texte alternatif obligatoire." : "alternative text required."}</li>
      <li><code>component</code> · {fr ? "composant fourni par la page dans la propriété components." : "component the page supplies through the components prop."}</li>
      <li>{fr ? "Autre type · fournissez son composant dans la propriété visuals." : "Any other kind · supply its component through the visuals prop."}</li>
    </ul>
    <p>{fr
      ? "Le texte de l’auteur s’affiche toujours comme du texte. Les gestionnaires d’événements, les styles, le HTML et les adresses non sûres sont retirés des propriétés."
      : "Author text is always printed as text. Event handlers, styles, HTML and unsafe URLs are dropped from the props."}</p>
    <h2>{fr ? "Options" : "Options"}</h2>
    <ul>
      <li><code>readOnly</code> · {fr ? "retire les champs, les commentaires et la réponse, et marque l’option retenue." : "removes the inputs, the comments and the answer, and marks the selected option."}</li>
      <li><code>storage</code> · {fr ? "conserve le brouillon. Sans lui, le brouillon disparaît avec le composant." : "keeps the draft. Without it the draft goes away with the component."}</li>
      <li><code>initialChoice</code> · {fr ? "none par défaut : rien n’est choisi, et la réponse indique sans_reponse. Avec recommended, une option laissée telle quelle porte la mention preselection." : "none by default: nothing is chosen, and the answer reads sans_reponse. With recommended, an option left as is carries a preselection mark."}</li>
      <li><code>onAnswer</code> · {fr ? "reçoit la réponse et son YAML quand le lecteur la copie." : "receives the answer and its YAML when the reader copies it."}</li>
      <li><code>locale</code>, <code>labels</code>, <code>headingLevel</code> · {fr ? "langue (fr ou en), libellés et niveau du titre." : "language (fr or en), wording and title level."}</li>
    </ul>
    <h2>{fr ? "Sans interface" : "Headless"}</h2>
    <p>{fr
      ? "Le contrôleur ne dépend ni du DOM ni d’un framework. Les composants Vue et Preact s’appuieront sur lui."
      : "The controller depends on neither the DOM nor a framework. The Vue and Preact components will build on it."}</p>
    <CodeSnippet code={headless} language="js" />
  </section>
</div>

<style>
  .dossier-controls {
    align-items: center;
    display: flex;
    flex-wrap: wrap;
    gap: 0.75rem 1.5rem;
    margin-block-end: 1rem;
  }

  .dossier-controls p {
    margin: 0;
  }
</style>
