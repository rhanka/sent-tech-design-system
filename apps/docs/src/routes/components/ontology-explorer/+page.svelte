<script lang="ts">
  import { base } from "$app/paths";
  import {
    Badge,
    Button,
    EntityCard,
    HoverCard,
    OntologyExplorerShell
  } from "@sentropic/design-system-svelte";
  import type {
    EntityCardLabels,
    HoverCardLabels,
    OntologyExplorerLabels
  } from "@sentropic/design-system-svelte";
  import { ENTITY_CARD_GEOMETRY, type ExplorerViewKind, type Selection } from "@sentropic/diagram-canvas";
  import { locale } from "$lib/locale.svelte";
  import {
    ENTITY_COUNT,
    demoCards,
    demoHover,
    entityId,
    explorerDocument,
    overflowCard
  } from "$lib/ontology-explorer/fixture";

  const fr = (frText: string, enText: string) => (locale.value === "fr" ? frText : enText);

  // The shell carries no `locale` prop in Lot 1: a host localises it by passing
  // EVERY string through `labels`. This is that object, so the demo is French
  // while the component defaults stay English.
  const EXPLORER_LABELS_FR: OntologyExplorerLabels = {
    navigation: "Arborescence de l'ontologie",
    inspector: "Inspecteur d'entité",
    main: "Graphe de l'ontologie",
    graph: { lineage: "Vue lignée", erd: "Vue entité-relation" },
    placeholder: "La figure arrive au lot suivant : ce panneau est un emplacement nommé.",
    viewSwitch: "Vue",
    lineage: "Lignée",
    erd: "ERD",
    expandLeft: "Déployer l'arborescence",
    collapseLeft: "Replier l'arborescence",
    expandRight: "Déployer l'inspecteur",
    collapseRight: "Replier l'inspecteur",
    status: "État de l'explorateur",
    diagnostics: "Diagnostics",
    noDiagnostics: "Aucun diagnostic.",
    entities: (count) => `${count} ${count === 1 ? "entité" : "entités"}`,
    ungrouped: "Sans groupe",
    keyboardHelp: "Raccourcis clavier",
    shortcuts: {
      toggleLeft: "[ — afficher ou masquer l'arbre",
      toggleRight: "] — afficher ou masquer l'inspecteur",
      search: "Ctrl/⌘ K — aller au champ de recherche",
      escape: "Échap — effacer la sélection, puis la recherche"
    },
    empty: "Ce document ne contient aucune entité.",
    tree: {
      tree: "Arborescence de l'ontologie",
      search: "Rechercher dans l'ontologie",
      searchPlaceholder: "Rechercher un libellé ou un terme",
      noResults: "Aucune entité ne correspond à cette recherche.",
      capped: (shown, total) => `Les ${shown} premiers résultats sur ${total} — affinez la recherche.`,
      kinds: { lane: "Couloir", band: "Bande", frame: "Domaine" },
      entities: (count) => `${count} ${count === 1 ? "entité" : "entités"}`,
      inGroups: (path) => `dans ${path.join(" › ")}`
    },
    inspectorLabels: {
      empty: "Sélectionnez une entité pour l'inspecter.",
      properties: "Propriétés",
      provenance: "Provenance",
      slides: "Diapositives",
      workbooks: "Classeurs",
      neighbours: "Voisins",
      close: "Fermer l'inspecteur",
      directionIn: "entrant",
      directionOut: "sortant",
      externalHint: "s'ouvre dans un nouvel onglet"
    }
  };

  const CARD_LABELS_FR: Partial<EntityCardLabels> = {
    moreRows: (hiddenCount) => `+${hiddenCount} de plus`,
    expandGroup: (label) => `Développer ${label}`,
    collapseGroup: (label) => `Replier ${label}`,
    expandFold: "Déplier la carte d'entité",
    collapseFold: "Replier la carte d'entité",
    rows: "Attributs",
    badges: {
      PK: "clé primaire",
      FK: "clé étrangère",
      UK: "clé unique",
      AK: "clé alternative",
      NN: "non nul",
      "?": "facultatif"
    }
  };

  const HOVER_LABELS_FR: Partial<HoverCardLabels> = {
    truncatedMark: "…",
    truncatedHint: "(tronqué)"
  };

  const explorerLabels = $derived(locale.value === "fr" ? EXPLORER_LABELS_FR : undefined);
  const cardLabels = $derived(locale.value === "fr" ? CARD_LABELS_FR : undefined);
  const hoverLabels = $derived(locale.value === "fr" ? HOVER_LABELS_FR : undefined);

  const source = explorerDocument();
  // Feed the available width back to the measurer so a narrow card refits
  // its labels while retaining the same font sizes and row pitch.
  let availableWidth = $state(0);
  const cardWidth = $derived(Math.min(availableWidth || ENTITY_CARD_GEOMETRY.width, ENTITY_CARD_GEOMETRY.width));
  const cards = $derived(demoCards(cardWidth));
  const wideCard = $derived(overflowCard(cardWidth));
  const hover = demoHover();

  let view = $state<ExplorerViewKind>("lineage");
  // `entity-03` carries two refused schemes, so the inspector shows labels that
  // are deliberately NOT links (design §1.A.2).
  let selection = $state<Selection | undefined>({ entityId: entityId(3) });

  type LogEntry = { readonly kind: string; readonly text: string };
  let log = $state<LogEntry[]>([]);
  const record = (kind: string, text: string) => {
    log = [{ kind, text }, ...log].slice(0, 4);
  };
  const labelOf = (id: string | undefined): string =>
    (id === undefined ? undefined : source.entities[id]?.label) ?? "—";

  function onViewChange(next: ExplorerViewKind) {
    view = next;
    record(fr("vue", "view"), next);
  }
  function onSelectionChange(next: Selection | undefined) {
    selection = next;
    record(fr("sélection", "selection"), labelOf(next?.entityId));
  }
  function onReveal(id: string) {
    record(fr("révélation", "reveal"), labelOf(id));
  }
  function onInspectorNavigate(target: { entityId: string } | { href: string; external?: boolean }) {
    record(
      fr("navigation", "navigation"),
      "entityId" in target ? labelOf(target.entityId) : target.href
    );
  }
</script>

<svelte:head>
  <title>Explorateur d'ontologie — arbre, inspecteur, carte d'entité</title>
</svelte:head>

<div class="docs-page">
  <section class="docs-hero">
    <p class="docs-hero-kicker">{fr("Composant · Ontologie", "Component · Ontology")}</p>
    <div class="docs-hero-title">
      <h1>{fr("Explorateur d'ontologie", "Ontology explorer")}</h1>
      <Badge tone="success">{fr("Documenté", "Documented")}</Badge>
    </div>
    <p>
      {fr(
        "L'explorateur d'ontologie est une coquille à trois panneaux : l'arbre à gauche, la figure au centre, l'inspecteur d'entité à droite, un bandeau d'état en bas. Le lot 1 livre la coquille, l'arbre, l'inspecteur, la carte d'entité et la carte de survol ; la figure elle-même arrive au lot suivant et sa place est, pour l'instant, un panneau nommé.",
        "The ontology explorer is a three-pane shell: the tree on the left, the figure in the centre, the entity inspector on the right, and a status strip at the bottom. Lot 1 ships the shell, the tree, the inspector, the entity card and the hover card; the figure itself lands in the next lot and its place is a labelled pane for now."
      )}
    </p>
    <p>
      {fr(
        `Le document montré est synthétique : ${ENTITY_COUNT} entités, 3 couloirs, 6 bandes, 4 cadres. Aucun contenu client, aucun identifiant interne à l'écran — l'explorateur ne parle qu'en libellés.`,
        `The document shown is synthetic: ${ENTITY_COUNT} entities, 3 lanes, 6 bands, 4 frames. No client content, no internal identifier on screen — the explorer only ever speaks in labels.`
      )}
    </p>
    <a href={base + "/components/ontology-studio"}>
      {fr("Explorer les graphes et les citations dans Ontology Studio", "Explore graphs and citations in Ontology Studio")}
    </a>
  </section>

  <section class="docs-section">
    <h2>{fr("La coquille, l'arbre et l'inspecteur", "The shell, the tree and the inspector")}</h2>
    <p>
      {fr(
        "Trois panneaux toujours montés : replier un panneau le réduit à un rail de 40 px, il ne le démonte jamais — la sélection, la recherche et le défilement survivent au repli. Les panneaux repliés sont `hidden` et `inert`, donc hors de l'ordre de tabulation et hors de l'arbre d'accessibilité.",
        "Three panes that are always mounted: collapsing a pane reduces it to a 40 px rail, it never unmounts it — the selection, the search text and the scroll offset survive the collapse. A collapsed pane is `hidden` and `inert`, so it leaves the tab order and the accessibility tree."
      )}
    </p>
    <ul class="ontologyKeys">
      <li><kbd>[</kbd> et <kbd>]</kbd> — {fr("replier ou déployer l'arbre et l'inspecteur ; ignorés quand le focus est dans un champ de texte.", "collapse or expand the tree and the inspector; ignored while the focus is in a text field.")}</li>
      <li><kbd>Ctrl</kbd>/<kbd>⌘</kbd> + <kbd>K</kbd> — {fr("aller au champ de recherche de l'arbre.", "jump to the tree's search field.")}</li>
      <li><kbd>Échap</kbd> — {fr("effacer la sélection d'abord, la recherche ensuite : la touche ne vide jamais les deux d'un coup.", "clear the selection first, the search next: the key never empties both at once.")}</li>
    </ul>
    <div class="ontologyExplorerFrame">
      <OntologyExplorerShell
        document={source}
        {view}
        {selection}
        labels={explorerLabels}
        persistenceKey="docs-ontology-explorer"
        onViewChange={onViewChange}
        onSelectionChange={onSelectionChange}
        onReveal={onReveal}
        onInspectorNavigate={onInspectorNavigate}
      />
    </div>
    <div class="ontologyLog">
      <p class="ontologyLogTitle">{fr("Événements émis", "Emitted events")}</p>
      {#if log.length === 0}
        <p class="ontologyLogQuiet">
          {fr(
            "Sélectionnez une entité, cherchez, changez de vue : la coquille remonte ses événements ici.",
            "Select an entity, search, switch views: the shell reports its events here."
          )}
        </p>
      {:else}
        <ol>
          {#each log as entry, index (`${entry.kind}-${index}`)}
            <li><span class="ontologyLogKind">{entry.kind}</span> {entry.text}</li>
          {/each}
        </ol>
      {/if}
    </div>
  </section>

  <section class="docs-section">
    <h2>{fr("La carte d'entité", "The entity card")}</h2>
    <p>
      {fr(
        "Une seule carte pour les trois variantes : `lineage`, `erd-crowsfoot` et `erd-barker`. La fonction `measureEntityCard()` mesure la carte selon la largeur disponible ; le composant n'est que son jumeau DOM, et `renderEntityCardSvg()` peint la même géométrie pour l'export statique. Un groupe est une bande repliable dans la carte, un sous-type une boîte dans la boîte chez Barker et une bande indentée ailleurs ; l'indentation est une géométrie mesurée de 12 unités par niveau, jamais une marge devinée.",
        "One card for all three variants: `lineage`, `erd-crowsfoot` and `erd-barker`. `measureEntityCard()` fits the model to the available width; the component is only its DOM twin, and `renderEntityCardSvg()` paints the same geometry for static export. A group is a collapsible band inside the card, a subtype a box inside the box in Barker and an indented band elsewhere; the indent is measured geometry, 12 units per level, never a guessed margin."
      )}
    </p>
    <div class="ontologyCards" bind:clientWidth={availableWidth}>
      {#each cards as demo (demo.variant)}
        <div class="ontologyCard">
          <p class="ontologyCardCaption">{demo.variant}</p>
          <EntityCard
            model={demo.model}
            variant={demo.variant}
            labels={cardLabels}
            selected={demo.variant === "lineage"}
            onSelect={() => record(fr("carte", "card"), demo.model.title)}
          />
        </div>
      {/each}
    </div>
    <p>
      {fr(
        "La carte n'a aucun plafond de lignes : la vue décide, pas le peintre. Ci-dessous 44 attributs avec une fenêtre de 12 lignes — la queue est repliée en une seule ligne « +33 de plus », jamais en une carte partielle qui mentirait sur ce qu'elle contient.",
        "The card has no row cap of its own: the view decides, not the painter. Below, 44 attributes with a 12-row window — the tail folds into a single “+33 more” row, never into a partial card that would lie about its content."
      )}
    </p>
    <div class="ontologyCard ontologyCard--wide">
      <p class="ontologyCardCaption">44 {fr("attributs", "attributes")}</p>
      <EntityCard model={wideCard} variant="erd-crowsfoot" labels={cardLabels} />
    </div>
  </section>

  <section class="docs-section">
    <h2>{fr("La carte de survol", "The hover card")}</h2>
    <p>
      {fr(
        "DS-1 : le survol ne reçoit qu'une charge de texte d'affichage, plafonnée à 2048 octets UTF-8 — un identifiant ne peut pas s'y glisser, un trimeur déterministe raccourcit dans un ordre fixe (lignes de propriétés, puis l'extrait, puis le titre) sans jamais couper une ligne ni un point de code. DS-2 : une charge sans description ne rend rien du tout. DS-3 : la provenance est toujours peinte et n'est jamais tronquée. Échap referme la carte sans fermer ce qu'elle survole.",
        "DS-1: the hover receives only a display-text payload, capped at 2048 UTF-8 bytes — no identifier can slip in, and a deterministic trimmer shortens in a fixed order (property rows, then the excerpt, then the title) without ever cutting a row or a code point. DS-2: a payload with nothing to describe renders nothing at all. DS-3: provenance is always painted and never trimmed. Escape dismisses the card without dismissing what it hovers."
      )}
    </p>
    <div class="ontologyHover">
      <HoverCard payload={hover.full} labels={hoverLabels}>
        <Button variant="secondary">{fr("Survol complet", "Complete hover")}</Button>
      </HoverCard>
      <HoverCard payload={hover.trimmed} labels={hoverLabels}>
        <Button variant="secondary">{fr("Survol tronqué", "Trimmed hover")}</Button>
      </HoverCard>
      <HoverCard payload={hover.silent} labels={hoverLabels}>
        <Button variant="ghost">{fr("Rien à décrire", "Nothing to describe")}</Button>
      </HoverCard>
    </div>
    <p class="ontologyNote">
      {fr(
        "Le troisième déclencheur est focusable et cliquable : il ne montre aucune carte, parce que la charge dit `described: false`. C'est la différence entre un survol vide et un survol cassé.",
        "The third trigger is focusable and clickable: it shows no card at all, because the payload says `described: false`. That is the difference between an empty hover and a broken one."
      )}
    </p>
  </section>

  <section class="docs-section">
    <h2>{fr("Accessibilité et portée", "Accessibility and scope")}</h2>
    <ul class="ontologyA11y">
      <li>{fr("L'arbre est un repère `navigation` nommé, chaque rangée annonce son compte d'entités et son type.", "The tree is a named `navigation` landmark; every row announces its entity count and its kind.")}</li>
      <li>{fr("L'inspecteur nomme chacune de ses sections et garde les liens refusés en texte : le libellé reste, le `href` n'arrive jamais au DOM.", "The inspector names each of its sections and keeps refused links as text: the label stays, the `href` never reaches the DOM.")}</li>
      <li>{fr("Carte : le repli et les groupes sont des boutons nommés avec `aria-expanded` ; la barre de clés porte une description, pas seulement trois initiales.", "Card: the fold and the groups are named buttons with `aria-expanded`; the key chips carry a description, not just three initials.")}</li>
      <li>{fr("Survol : la carte est liée au déclencheur par `aria-describedby`, se referme sur Échap et n'apparaît pas au toucher.", "Hover: the card is tied to the trigger by `aria-describedby`, closes on Escape and never appears on touch.")}</li>
      <li>{fr("Aucun texte ni couleur littérale dans les composants : tout vient des jetons, clair comme sombre. La page, elle, ne pose que des tailles de cadre.", "No literal text or colour in the components: everything comes from tokens, light and dark. The page itself only sets frame sizes.")}</li>
      <li>
        {fr(
          "Portée du lot 1 : la figure centrale est un emplacement nommé, les adaptateurs React, Vue et Angular n'existent pas encore, et les libellés sont localisables par `labels` — pas par un prop `locale`.",
          "Lot 1 scope: the centre figure is a labelled placeholder, the React, Vue and Angular adapters do not exist yet, and labels are localisable through `labels` — not through a `locale` prop."
        )}
      </li>
    </ul>
  </section>
</div>

<style>
  .ontologyExplorerFrame {
    block-size: 34rem;
    border: 1px solid var(--st-semantic-border-subtle);
    border-radius: var(--st-radius-lg, 0.75rem);
    overflow: hidden;
  }

  .ontologyKeys {
    color: var(--st-semantic-text-secondary);
    display: grid;
    font-size: 0.875rem;
    gap: 0.25rem;
    list-style: none;
    margin: 0 0 1rem;
    padding: 0;
  }

  .ontologyLog {
    border: 1px solid var(--st-semantic-border-subtle);
    border-radius: var(--st-radius-md, 0.5rem);
    font-size: 0.875rem;
    margin-block-start: 1rem;
    padding: 0.75rem 1rem;
  }

  .ontologyLogTitle {
    font-weight: 600;
    margin: 0 0 0.25rem;
  }

  .ontologyLogQuiet {
    color: var(--st-semantic-text-secondary);
    margin: 0;
  }

  .ontologyLog ol {
    display: grid;
    gap: 0.125rem;
    margin: 0;
    padding-inline-start: 1.25rem;
  }

  .ontologyLogKind {
    color: var(--st-semantic-text-secondary);
    font-variant: all-small-caps;
    letter-spacing: 0.04em;
  }

  .ontologyCards {
    contain: inline-size;
    align-items: flex-start;
    display: flex;
    flex-wrap: wrap;
    gap: 1rem;
  }

  .ontologyCard {
    /* Each card takes a full measured column. Wrap before shrinking. */
    flex: none;
    min-inline-size: 0;
  }

  .ontologyCard--wide {
    contain: inline-size;
    margin-block-start: 1rem;
  }

  .ontologyCardCaption {
    color: var(--st-semantic-text-secondary);
    font-family: var(--st-font-mono, ui-monospace, monospace);
    font-size: 0.75rem;
    margin: 0 0 0.375rem;
  }

  .ontologyHover {
    align-items: center;
    display: flex;
    flex-wrap: wrap;
    gap: 1rem;
  }

  .ontologyNote {
    color: var(--st-semantic-text-secondary);
    font-size: 0.875rem;
  }

  .ontologyA11y {
    display: grid;
    gap: 0.375rem;
  }

  @media (max-width: 40rem) {
    .ontologyExplorerFrame {
      block-size: 30rem;
    }
  }
</style>
