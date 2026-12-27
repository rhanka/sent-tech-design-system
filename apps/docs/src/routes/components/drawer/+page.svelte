<script lang="ts">
  import { Badge, Button, CodeSnippet, Drawer } from "@sentropic/design-system-svelte";
  import { t } from "$lib/i18n";
  import { locale } from "$lib/locale.svelte";
  import TabbedLiveExample from "$lib/framework/TabbedLiveExample.svelte";

  const fr = (frText: string, enText: string) => (locale.value === "fr" ? frText : enText);

  // Bounded-dock demo (REQ-R7-28): a 520 px chat surface with
  // `position: relative` keeps a contained drawer and its backdrop inside.
  let dockOpen = $state(true);

  const containedSvelteCode = `<!-- Parent positionné : le drawer borné reste dedans. -->
<div style="position: relative; width: 520px; max-width: 100%; overflow: hidden;">
  <Drawer
    bind:open={dockOpen}
    side="left"
    contained
    title="Portefeuilles"
    closeLabel="Fermer"
  >
    <p>Arbre et panneau du périmètre…</p>
  </Drawer>
</div>`;

  const containedVueCode = `<!-- Positioned parent: the contained drawer stays inside. -->
<div style="position: relative; width: 520px; max-width: 100%; overflow: hidden;">
  <Drawer
    :open="dockOpen"
    placement="left"
    contained
    title="Portefeuilles"
    close-label="Fermer"
    @close="dockOpen = false"
  >
    <p>Arbre et panneau du périmètre…</p>
  </Drawer>
</div>`;
</script>

<div class="docs-page">
  <section class="docs-hero">
    <p class="docs-hero-kicker">{fr("Composant · Overlay", "Component · Overlay")}</p>
    <div class="docs-hero-title">
      <h1>Drawer</h1>
      <Badge tone="success">{t(locale.value, "statusStable")}</Badge>
    </div>
    <p>
      {fr(
        "Panneau latéral coulissant pour un workflow secondaire : inspection, configuration, revue côte à côte, sans quitter l'écran courant. Il s'ouvre à droite (défaut) ou à gauche et garde le contexte visible derrière le fond.",
        "Sliding side panel for a secondary workflow: inspection, configuration, side-by-side review, without leaving the current screen. It opens on the right (default) or left and keeps the context visible behind the backdrop."
      )}
    </p>
  </section>

  <section class="docs-section">
    <h2>{fr("Quand l'utiliser", "When to use")}</h2>
    <ul class="docs-list docs-list--plain">
      <li>{fr("Afficher les détails d'un élément sélectionné dans une liste ou une table.", "Show the details of an item selected in a list or table.")}</li>
      <li>{fr("Présenter un formulaire de configuration plus long qu'un modal.", "Present a configuration form longer than a modal.")}</li>
      <li>{fr("Permettre une revue côte à côte sans perdre le contexte de l'écran.", "Allow side-by-side review without losing the screen context.")}</li>
    </ul>
  </section>

  <section class="docs-section">
    <h2>{fr("Quand ne pas l'utiliser", "When not to use")}</h2>
    <ul class="docs-list docs-list--plain">
      <li>{fr("Pour une décision courte et bloquante : utilisez Modal.", "For a short, blocking decision: use Modal.")}</li>
      <li>{fr("Pour un détail compact ancré à un déclencheur : utilisez Popover.", "For compact detail anchored to a trigger: use Popover.")}</li>
      <li>{fr("Pour une notification éphémère : utilisez Toast.", "For an ephemeral notification: use Toast.")}</li>
    </ul>
  </section>

  <section class="docs-section">
    <h2>{fr("Exemple interactif", "Interactive example")}</h2>
    <p>{fr("Le panneau s'ancre à droite (défaut) ou à gauche, prop side côté Svelte, placement côté React/Vue/Angular, et un troisième panneau épingle un pied d'actions en bas. Escape ferme le panneau ; un clic sur le fond aussi. Choisissez l'onglet Svelte, React, Vue ou Angular : la démo est la vraie implémentation interactive du framework sélectionné.", "The panel anchors to the right (default) or left, the side prop in Svelte, placement in React/Vue/Angular, and a third panel pins an action footer at the bottom. Escape closes the panel; clicking the backdrop also closes it. Pick the Svelte, React, Vue, or Angular tab: the demo is the selected framework's real interactive implementation.")}</p>
    <TabbedLiveExample demo="drawer" title={fr("Démo interactive", "Interactive demo")} />
  </section>

  <section class="docs-section">
    <h2>{fr("Anatomie", "Anatomy")}</h2>
    <ul class="docs-list docs-list--plain">
      <li>{fr("Fond (.st-drawer__backdrop) : calque plein écran ; un clic dessus ferme le panneau. Avec contained (.st-drawer__backdrop--contained), calque borné au parent positionné.", "Backdrop (.st-drawer__backdrop): full-screen layer; clicking it closes the panel. With contained (.st-drawer__backdrop--contained), layer bounded to the positioned parent.")}</li>
      <li>{fr("Panneau (.st-drawer, role=\"dialog\", aria-modal) : largeur 24 rem par défaut, hauteur pleine.", "Panel (.st-drawer, role=\"dialog\", aria-modal): 24 rem wide by default, full height.")}</li>
      <li>{fr("En-tête (.st-drawer__header) : titre, description optionnelle et bouton de fermeture.", "Header (.st-drawer__header): title, optional description, and close button.")}</li>
      <li>{fr("Corps (.st-drawer__body) : contenu défilable.", "Body (.st-drawer__body): scrollable content.")}</li>
      <li>{fr("Pied (.st-drawer__footer) : zone d'actions optionnelle, alignée à droite.", "Footer (.st-drawer__footer): optional actions area, right-aligned.")}</li>
    </ul>
  </section>

  <section class="docs-section">
    <h2>{fr("Accessibilité", "Accessibility")}</h2>
    <ul class="docs-list docs-list--plain">
      <li>{fr("Le panneau a role=\"dialog\" et aria-modal=\"true\" ; aria-label reprend le titre.", "The panel has role=\"dialog\" and aria-modal=\"true\"; aria-label mirrors the title.")}</li>
      <li>{fr("Escape ferme le panneau ; un clic sur le fond le ferme également.", "Escape closes the panel; clicking the backdrop also closes it.")}</li>
      <li>{fr("La prop open est bindable : pilotez l'ouverture avec bind:open.", "The open prop is bindable: drive opening with bind:open.")}</li>
      <li>{fr("Prévoyez un déclencheur focusable et restituez-lui le focus à la fermeture côté hôte.", "Provide a focusable trigger and return focus to it on close in the host app.")}</li>
    </ul>
  </section>

  <section class="docs-section">
    <h2>{fr("Lignes directrices", "Guidelines")}</h2>
    <div class="docs-guidelines">
      <div class="docs-guideline docs-guideline--do">
        <p class="docs-guideline__tag">{fr("À faire", "Do")}</p>
        <ul>
          <li>{fr("Garder le contexte principal lisible derrière le panneau.", "Keep the main context legible behind the panel.")}</li>
          <li>{fr("Fixer les actions principales dans le pied.", "Pin the primary actions in the footer.")}</li>
        </ul>
      </div>
      <div class="docs-guideline docs-guideline--dont">
        <p class="docs-guideline__tag">{fr("À éviter", "Don't")}</p>
        <ul>
          <li>{fr("Ouvrir plusieurs drawers en cascade.", "Open multiple cascading drawers.")}</li>
          <li>{fr("Y reproduire la navigation principale de l'application.", "Reproduce the app's primary navigation inside it.")}</li>
        </ul>
      </div>
    </div>
  </section>

  <section class="docs-section">
    <h2>{fr("Tiroir borné (contained)", "Bounded drawer (contained)")}</h2>
    <p>
      {fr(
        "Par défaut, le fond couvre tout le viewport (position: fixed). Avec contained, le fond passe en position: absolute : le panneau et son fond restent dans le parent positionné — par exemple un dock de discussion de 520 px en position: relative, sans transform ni contain. Le parent donne la taille et overflow: hidden. Démo : le tiroir est borné au cadre ci-dessous, le reste de la page reste cliquable.",
        "By default the backdrop covers the whole viewport (position: fixed). With contained, the backdrop switches to position: absolute: panel and backdrop stay inside the positioned parent — for example a 520 px chat dock with position: relative and no transform or contain. The parent provides size and overflow: hidden. Demo: the drawer is bounded to the frame below; the rest of the page stays clickable."
      )}
    </p>
    <div class="docs-demo">
      <Button variant="secondary" aria-label={fr("Rouvrir le tiroir", "Reopen drawer")} onclick={() => (dockOpen = true)}>{fr("Rouvrir", "Reopen drawer")}</Button>
      <div
        style="position: relative; width: 520px; max-width: 100%; height: 26rem; overflow: hidden; border: 1px solid var(--st-semantic-border-subtle); border-radius: 0.5rem; margin-block-start: 1rem;"
      >
        <div style="padding: 1rem;">
          <p style="margin: 0 0 0.5rem;"><strong>{fr("Fil de discussion (520 px)", "Thread (520 px)")}</strong></p>
          <p style="margin: 0; color: var(--st-semantic-text-secondary);">
            {fr("Le tiroir borné recouvre cette surface uniquement.", "The bounded drawer covers this surface only.")}
          </p>
        </div>
        <Drawer
          bind:open={dockOpen}
          side="left"
          contained
          title={fr("Portefeuilles", "Portfolios")}
          description={fr("Tiroir borné au dock.", "Drawer bounded to the dock.")}
          closeLabel={fr("Fermer", "Close")}
        >
          <p>{fr("Arbre et panneau du périmètre : le fond ne déborde pas du dock.", "Scope tree and panel: the backdrop never leaves the dock.")}</p>
        </Drawer>
      </div>
    </div>
    <h3>Svelte</h3>
    <CodeSnippet code={containedSvelteCode} language="svelte" />
    <h3>Vue</h3>
    <CodeSnippet code={containedVueCode} language="vue" />
  </section>

  <section class="docs-section">
    <h2>{t(locale.value, "apiTitle")}</h2>
    <table class="docs-table">
      <thead>
        <tr><th>Prop</th><th>Type</th><th>{fr("Défaut", "Default")}</th><th>Description</th></tr>
      </thead>
      <tbody>
        <tr><td><code>open</code></td><td><code>boolean</code> ({fr("bindable", "bindable")})</td><td><code>false</code></td><td>{fr("Affiche le panneau et son fond.", "Renders the panel and its backdrop.")}</td></tr>
        <tr><td><code>title</code></td><td><code>string</code></td><td><em>{fr("requis", "required")}</em></td><td>{fr("Titre du panneau, repris dans aria-label.", "Panel title, mirrored in aria-label.")}</td></tr>
        <tr><td><code>description</code></td><td><code>string</code></td><td><em>{fr("optionnel", "optional")}</em></td><td>{fr("Texte secondaire sous le titre.", "Secondary text under the title.")}</td></tr>
        <tr><td><code>side</code></td><td><code>"left" | "right"</code></td><td><code>"right"</code></td><td>{fr("Côté d'ancrage du panneau.", "Side the panel anchors to.")}</td></tr>
        <tr><td><code>contained</code></td><td><code>boolean</code></td><td><code>false</code></td><td>{fr("Borne le panneau et son fond dans le parent positionné (fond absolute au lieu de fixed). Vue : prop contained. Défaut inchangé (REQ-R7-28).", "Bounds the panel and its backdrop inside the positioned parent (absolute instead of fixed backdrop). Vue: contained prop. Default unchanged (REQ-R7-28).")}</td></tr>
        <tr><td><code>closeLabel</code></td><td><code>string</code></td><td><code>"Close"</code></td><td>{fr("aria-label du bouton de fermeture.", "aria-label of the close button.")}</td></tr>
        <tr><td><code>onclose</code></td><td><code>() =&gt; void</code></td><td><em>{fr("optionnel", "optional")}</em></td><td>{fr("Appelé à la fermeture (Escape, clic fond ou bouton).", "Called on close (Escape, backdrop click, or button).")}</td></tr>
        <tr><td><code>children</code></td><td><code>Snippet</code></td><td><em>{fr("optionnel", "optional")}</em></td><td>{fr("Contenu du corps.", "Body content.")}</td></tr>
        <tr><td><code>footer</code></td><td><code>Snippet</code></td><td><em>{fr("optionnel", "optional")}</em></td><td>{fr("Zone d'actions en pied.", "Footer actions area.")}</td></tr>
        <tr><td><code>class</code></td><td><code>string</code></td><td><em>{fr("optionnel", "optional")}</em></td><td>{fr("Classe(s) sur le panneau.", "Class(es) on the panel.")}</td></tr>
        <tr><td>{fr("Autres attributs", "Other attributes")}</td><td><code>HTMLAttributes&lt;HTMLElement&gt;</code></td><td>N/A</td><td>{fr("Propagés sur le <aside> panneau.", "Spread onto the <aside> panel.")}</td></tr>
      </tbody>
    </table>
  </section>

  <section class="docs-section">
    <h2>{t(locale.value, "tokensTitle")}</h2>
    <ul class="docs-token-list">
      <li><code>--st-component-drawer-backdrop</code></li>
      <li><code>--st-component-drawer-zIndex</code></li>
      <li><code>--st-component-drawer-surface</code></li>
      <li><code>--st-component-drawer-border</code></li>
      <li><code>--st-component-drawer-shadow</code></li>
      <li><code>--st-component-drawer-width</code></li>
    </ul>
  </section>
</div>
