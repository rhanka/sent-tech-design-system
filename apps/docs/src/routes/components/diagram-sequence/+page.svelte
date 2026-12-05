<script lang="ts">
  import { DiagramSceneFigure } from "@sentropic/design-system-svelte";
  import type { DiagramSceneCamera, DiagramSceneFigureProps } from "@sentropic/design-system-svelte";
  import { m3ProfileRegistry, shippedExecutorBindings } from "@sentropic/diagram-core";
  import { sequenceDocument, sequenceFragments, sequenceMessages, sequenceParticipants, sequencePresentation, sequenceReading } from "$lib/diagram-scenes/sequence";

  const registry = m3ProfileRegistry as DiagramSceneFigureProps["registry"];
  const bindings = shippedExecutorBindings as DiagramSceneFigureProps["bindings"];

  let camera = $state<DiagramSceneCamera | null>(null);
  let phone = $state(false);
  let selected = $state<string | null>(null);

  const readout = $derived(camera === null ? "—" : `${camera.readout} %`);
</script>

<svelte:head>
  <title>Diagramme de séquence — sequence@1</title>
</svelte:head>

<main class="docs-page">
  <section class="docs-hero">
    <p class="docs-hero-kicker">Diagramme · Séquence</p>
    <div class="docs-hero-title">
      <h1>Séquence (sequence@1)</h1>
      <span class="docs-badge">Documenté</span>
    </div>
    <p>
      La famille de séquence d'ordre 1 : une <strong>matrice temps-espace</strong>, une
      ligne de vie verticale par participant et une ligne horizontale par message. Ce
      n'est pas une scène de cartes : aucun connecteur n'est routé, aucune étagère n'est
      garnie. La géométrie est une fonction déterministe du document, et l'axe du temps
      est <em>écrit</em> (<code>step</code>), jamais déduit de l'ordre de déclaration.
    </p>
  </section>

  <section class="docs-section">
    <h2>Exemple</h2>
    <p>
      Trois lignes de vie, six messages et une frame <code>alt</code> : un appel
      synchrone qui active le récepteur, une réservation et sa notification dans le
      stock, deux retours, et un appel réflexif. L'exemple est neutre — aucun contenu
      client.
    </p>
    <div class="sceneControls">
      <button type="button" class="sceneButton" onclick={() => (phone = !phone)}>
        {phone ? "Revenir à la largeur bureau" : "Simuler un cadre de téléphone"}
      </button>
    </div>
    <div class="sceneFrame" class:sceneFrame--phone={phone} data-sequence-frame>
      <DiagramSceneFigure
        document={sequenceDocument}
        presentation={sequencePresentation}
        {registry}
        {bindings}
        title="Prise de commande"
        label="Scène de séquence : prise de commande, client, passerelle et stock"
        onSelect={(event) => (selected = event.entityId)}
        onCameraChange={(next) => (camera = next)}
      />
    </div>
  </section>

  <section class="docs-section" id="interactions">
    <h2>Interactions</h2>
    <p>
      Tout ce que la scène sait faire aujourd'hui fonctionne ici, en direct, sur le
      document ci-dessus.
    </p>

    <h3>Lire la matrice</h3>
    <p>
      Les colonnes viennent du rang après tri par <code>order</code> puis par identifiant :
      deux participants qui partagent un <code>order</code> obtiennent quand même une
      colonne chacun. Les rangées suivent le <code>step</code> écrit ; insérer un message
      ailleurs dans le document ne réordonne jamais le dessin.
    </p>
    <ul class="sceneList">
      <li><code>participant</code> — nom, <code>kind</code> (acteur, service, stock, externe), <code>order</code>, sous-titre.</li>
      <li><code>message</code> — <code>from</code> / <code>to</code> (un participant chacun), libellé, <code>kind</code> (synchrone, asynchrone, retour, réflexif), <code>step</code>, <code>activate</code>, et une référence de <code>fragment</code>.</li>
      <li><code>fragment</code> — <code>kind</code> (<code>alt</code>, <code>loop</code>, <code>opt</code>, <code>par</code>) et libellé. C'est une entité, pas un conteneur : l'appartenance vit sur le message, une seule fois.</li>
    </ul>

    <h3>Traits et pointes</h3>
    <p>
      Un appel est plein, synchrone ou asynchrone ; seul un retour est pointillé
      (<code>6 4</code>). Deux familles de pointes, comme le registre de connecteurs r7 :
      tête pleine pour <code>sync</code> et <code>self</code>, chevron ouvert pour
      <code>async</code> et <code>return</code>.
    </p>

    <h3>Mesure du texte</h3>
    <p>
      Le texte est mesuré puis mis en boîte : le nom d'un participant se replie dans son
      en-tête, qui grandit avec ses lignes (les messages commencent sous le plus haut), et
      un libellé de message se replie à la largeur allouée, sa rangée grandissant avec lui.
      Rien n'est tronqué et rien ne sort du viewBox, y compris le libellé d'un message
      réflexif sur la dernière ligne de vie.
    </p>

    <h3>Frames et activations</h3>
    <p>
      Les frames sont dessinées derrière les messages, avec une bande d'en-tête et le tag
      <code>KIND [libellé]</code> peint en dernier ; un tag long se replie dans la frame et
      la bande grandit avec lui. Le rectangle couvre les colonnes de ses lignes de vie et
      borne exactement les rangées dont la référence <code>fragment</code> le nomme. Les
      activations sont des barres étroites sur la ligne de vie réceptrice, ouvertes par
      <code>activate: true</code> et peintes sous les traits.
    </p>

    <h3>Zoomer, panoramiquer, ajuster</h3>
    <p>
      « Zoom arrière », « Zoom avant », « Ajuster », « Tout voir » et « Plein écran » sont
      les contrôles de la scène ; <kbd>Ctrl</kbd> + molette et le pincement zooment. Un
      dessin de séquence se lit de haut en bas : la caméra le cadre à sa taille de
      lecture, ne l'agrandit jamais et le réduit sur une colonne étroite
      (<code>fit.pans</code> reste faux). Lecture courante :
      <code data-scene-camera>{readout}</code>.
    </p>

    <h3>Largeurs 16:9 et 9:16</h3>
    <p>
      La largeur du dessin est celle du contenu — les participants, pas la fenêtre. L'hôte
      met toute la matrice à l'échelle de sa colonne, donc la colonne large 16:9 et la
      colonne étroite 9:16 portent les mêmes lignes de vie, les mêmes messages et les
      mêmes frames, jamais une variante tronquée.
      <button type="button" class="sceneButton" onclick={() => (phone = !phone)}>
        {phone ? "Revenir à la largeur bureau" : "Simuler un cadre de téléphone"}
      </button>
    </p>

    <h3>Sélectionner une entité</h3>
    <p>Cliquez un participant ou un message : la scène émet <code>onSelect(&#123; entityId &#125;)</code>.</p>
    <p class="sceneStatus" data-scene-selection>
      {#if selected}
        <strong>payload onSelect :</strong> <code>&#123; entityId: "{selected}" &#125;</code>
      {:else}
        <span class="sceneStatus-hint">Aucune sélection — cliquez un participant.</span>
      {/if}
    </p>

    <h3>Table chronologique de repli</h3>
    <p>
      Les deux hôtes exposent la même matrice sous forme de table chronologique
      (<code># | De | Vers | Type | Message | Frame</code>) pour les technologies
      d'assistance, et <code>renderSequenceTable</code> la rend hors du navigateur.
    </p>
    <table class="sceneTable">
      <caption>Table de repli de la scène montrée</caption>
      <thead>
        <tr><th scope="col">#</th><th scope="col">De</th><th scope="col">Vers</th><th scope="col">Type</th><th scope="col">Message</th><th scope="col">Frame</th></tr>
      </thead>
      <tbody>
        {#each sequenceReading as row (row.step)}
          <tr>
            <td>{row.step + 1}</td>
            <td>{row.from}</td>
            <td>{row.to}</td>
            <td><code>{row.kind}</code></td>
            <td>{row.label}</td>
            <td>{row.fragment ?? "—"}</td>
          </tr>
        {/each}
      </tbody>
    </table>

    <h3>Édition — prévu</h3>
    <p class="scenePlanned">
      <strong>Prévu, pas livré.</strong> Cette page ne simule rien : déplacer un
      participant, insérer un message ou renommer une ligne de vie n'existe pas encore
      dans la scène. Les commandes transactionnelles et leur inverse logique sont
      spécifiées dans
      <a href="https://github.com/rhanka/sent-tech-design-system/blob/main/packages/diagram-core/src/commands.ts">packages/diagram-core/src/commands.ts</a>,
      et la page les branchera quand elles seront exposées par l'hôte.
    </p>
  </section>

  <section class="docs-section">
    <h2>Limites de la scène</h2>
    <p>
      Aucune frame imbriquée, aucun message hors de sa frame, et l'axe du temps reste
      entièrement écrit : la scène ne devine jamais un ordre. La scène est
      <code>sequence@1</code> ; le profil est purement additif — <code>generic@1</code>,
      les profils <code>@1</code>/<code>@2</code> gelés et toutes les suites r7 gardent
      leurs octets. Le profil n'ajoute aucune tuile : le dessin peint avec les rôles
      sémantiques (<code>text-primary</code>, <code>surface-subtle</code>,
      <code>border-strong</code>, <code>border-subtle</code>), donc les jetons et les
      thèmes sont inchangés. Exemple travaillé :
      <a href="https://github.com/rhanka/sent-tech-design-system/blob/main/docs/diagram-library/SEQUENCE.md">docs/diagram-library/SEQUENCE.md</a>.
    </p>
    <p class="sceneStatus">
      {sequenceParticipants.length} participants · {sequenceMessages.length} messages ·
      {sequenceFragments.length} frame.
    </p>
  </section>

  <section class="docs-section">
    <h2>Accessibilité</h2>
    <ul class="sceneList">
      <li>La figure est un groupe nommé (prop <code>label</code>), la matrice et sa table de repli décrivent la même liste de messages.</li>
      <li>La caméra est un groupe de contrôles nommé, la lecture du zoom est annoncée.</li>
      <li>Aucun texte ni couleur littérale dans la scène : tout vient des jetons du thème, clair comme sombre.</li>
      <li>Sous <code>prefers-reduced-motion: reduce</code>, le cadrage s'applique sans transition.</li>
    </ul>
  </section>
</main>

<style>
  .docs-badge {
    border: 1px solid var(--docs-line);
    border-radius: 999px;
    color: var(--docs-muted);
    font-size: var(--docs-text-xs, 0.75rem);
    padding: 0.125rem 0.5rem;
  }

  .sceneFrame {
    border: 1px solid var(--docs-line);
    border-radius: var(--st-radius-md, 0.5rem);
    overflow: hidden;
    width: 100%;
  }

  .sceneFrame--phone {
    max-width: 390px;
  }

  .sceneButton {
    background: var(--st-semantic-surface-default, #fff);
    border: 1px solid var(--st-semantic-border-strong, #cbd5e1);
    border-radius: var(--st-radius-sm, 0.25rem);
    color: var(--st-semantic-text-primary, #0f172a);
    cursor: pointer;
    font-size: var(--docs-text-sm, 0.875rem);
    margin-top: 0.375rem;
    padding: 0.375rem 0.75rem;
  }

  .sceneButton:hover {
    background: var(--st-semantic-surface-hover, #f1f5f9);
  }

  .sceneControls {
    align-items: flex-end;
    display: flex;
    flex-wrap: wrap;
    gap: var(--st-spacing-3, 0.75rem);
    margin-bottom: 0.5rem;
  }

  .sceneList {
    font-size: var(--docs-text-sm, 0.875rem);
    max-width: 68ch;
  }

  .sceneStatus {
    font-size: var(--docs-text-sm, 0.875rem);
  }

  .sceneStatus-hint {
    color: var(--docs-muted);
  }

  .scenePlanned {
    border-left: 3px solid var(--docs-line);
    padding-left: 0.75rem;
  }

  .sceneTable {
    border-collapse: collapse;
    font-size: var(--docs-text-sm, 0.875rem);
    max-width: 68ch;
    width: 100%;
  }

  .sceneTable th,
  .sceneTable td {
    border-bottom: 1px solid var(--docs-line);
    padding: 0.25rem 0.5rem;
    text-align: left;
  }

  kbd {
    border: 1px solid var(--docs-line);
    border-radius: 0.25rem;
    font-size: 0.8em;
    padding: 0 0.25rem;
  }
</style>
