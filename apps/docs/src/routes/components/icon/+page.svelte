<script lang="ts">
  import TabbedExample from "$lib/framework/TabbedExample.svelte";
  import { Badge, ICON_NAMES, type IconName } from "@sentropic/design-system-svelte";
  import { locale } from "$lib/locale.svelte";
  import type { NodeSpec } from "$lib/framework/examples";

  // Le jeu est dérivé de ICON_NAMES (exporté par le paquet), jamais recopié :
  // la page ne peut donc pas diverger du jeu gelé côté DS. Le tableau des
  // significations est typé Record<IconName, …>, si bien qu'un nom ajouté au DS
  // sans description ici devient une erreur de type, pas un oubli silencieux.
  const MEANINGS: Record<IconName, { fr: string; en: string }> = {
    settings: { fr: "Réglages, préférences.", en: "Settings, preferences." },
    eye: { fr: "Afficher, rendre visible.", en: "Show, make visible." },
    "eye-off": { fr: "Masquer, rendre invisible.", en: "Hide, make invisible." },
    layers: { fr: "Couches, superposition.", en: "Layers, stacking." },
    target: { fr: "Cible, recentrage, focus.", en: "Target, recenter, focus." },
    close: { fr: "Fermer, retirer.", en: "Close, dismiss." },
    "chevron-down": { fr: "Déplier vers le bas.", en: "Expand downwards." },
    "chevron-right": { fr: "Déplier / naviguer vers la droite.", en: "Expand / navigate rightwards." },
    comment: { fr: "Commenter, ajouter une remarque.", en: "Comment, add a remark." },
    "circle-dashed": { fr: "Non classé, état indéterminé ou en attente.", en: "Unclassified, indeterminate or pending state." },
    // Site marketing set (Svelte registry only; React/Vue/Angular keep the 10 names above).
    "alert-triangle": { fr: "Avertissement, risque.", en: "Warning, risk." },
    "arrow-left": { fr: "Retour, précédent.", en: "Back, previous." },
    "arrow-up-right": { fr: "Lien sortant, ouvrir.", en: "Outbound link, open." },
    award: { fr: "Distinction, reconnaissance.", en: "Award, recognition." },
    "book-open": { fr: "Lecture, documentation.", en: "Reading, documentation." },
    "brain-circuit": { fr: "Intelligence artificielle.", en: "Artificial intelligence." },
    briefcase: { fr: "Mission, offre professionnelle.", en: "Engagement, professional offer." },
    "building-2": { fr: "Organisation, entreprise.", en: "Organisation, company." },
    calculator: { fr: "Calcul, comptabilité.", en: "Calculation, accounting." },
    calendar: { fr: "Date, échéance.", en: "Date, deadline." },
    camera: { fr: "Image, capture.", en: "Image, capture." },
    car: { fr: "Automobile, mobilité.", en: "Automotive, mobility." },
    "check-circle-2": { fr: "Validé, inclus.", en: "Validated, included." },
    clock: { fr: "Durée, temps de lecture.", en: "Duration, reading time." },
    cloud: { fr: "Infonuagique.", en: "Cloud." },
    code: { fr: "Code, développement.", en: "Code, development." },
    cog: { fr: "Mécanique, automatisation.", en: "Mechanics, automation." },
    compass: { fr: "Orientation, stratégie.", en: "Direction, strategy." },
    "dollar-sign": { fr: "Prix, finance.", en: "Price, finance." },
    "external-link": { fr: "Ouvre un site externe.", en: "Opens an external site." },
    factory: { fr: "Industrie, production.", en: "Industry, manufacturing." },
    "file-check": { fr: "Conformité, document validé.", en: "Compliance, validated document." },
    "file-text": { fr: "Document, article.", en: "Document, article." },
    "file-user": { fr: "CV, dossier de personne.", en: "Résumé, person file." },
    "flask-conical": { fr: "Expérimentation, PoC.", en: "Experiment, PoC." },
    github: { fr: "GitHub (marque, dépréciée dans lucide).", en: "GitHub (brand, deprecated in lucide)." },
    globe: { fr: "International, langue.", en: "International, language." },
    "graduation-cap": { fr: "Formation, éducation.", en: "Training, education." },
    handshake: { fr: "Partenariat, accord.", en: "Partnership, agreement." },
    heart: { fr: "Valeurs, santé.", en: "Values, health." },
    landmark: { fr: "Secteur public, institution.", en: "Public sector, institution." },
    "layout-grid": { fr: "Catalogue, vue en grille.", en: "Catalogue, grid view." },
    lightbulb: { fr: "Idée, innovation.", en: "Idea, innovation." },
    linkedin: { fr: "LinkedIn (marque, dépréciée dans lucide).", en: "LinkedIn (brand, deprecated in lucide)." },
    mail: { fr: "Courriel, contact.", en: "Email, contact." },
    map: { fr: "Carte, géographie.", en: "Map, geography." },
    "map-pin": { fr: "Adresse, localisation.", en: "Address, location." },
    menu: { fr: "Ouvrir le menu (burger).", en: "Open the menu (burger)." },
    "message-square": { fr: "Message, conversation.", en: "Message, conversation." },
    network: { fr: "Réseau, architecture.", en: "Network, architecture." },
    newspaper: { fr: "Actualités, blogue.", en: "News, blog." },
    package: { fr: "Produit, livrable.", en: "Product, deliverable." },
    palette: { fr: "Design, thème.", en: "Design, theme." },
    phone: { fr: "Téléphone, appel.", en: "Phone, call." },
    receipt: { fr: "Facture, reçu.", en: "Invoice, receipt." },
    rocket: { fr: "Lancement, mise en production.", en: "Launch, go-live." },
    scale: { fr: "Juridique, équilibre.", en: "Legal, balance." },
    "scan-search": { fr: "Détection, analyse.", en: "Detection, analysis." },
    search: { fr: "Recherche.", en: "Search." },
    shield: { fr: "Sécurité, protection.", en: "Security, protection." },
    "shield-check": { fr: "Sécurité vérifiée.", en: "Verified security." },
    ship: { fr: "Maritime, logistique.", en: "Maritime, logistics." },
    siren: { fr: "Urgence, alerte.", en: "Emergency, alert." },
    sparkles: { fr: "Nouveauté, IA générative.", en: "New, generative AI." },
    terminal: { fr: "Ligne de commande, outillage.", en: "Command line, tooling." },
    "trending-up": { fr: "Croissance, performance.", en: "Growth, performance." },
    unlock: { fr: "Ouvert, accès libre.", en: "Unlocked, open access." },
    "user-round": { fr: "Personne, profil.", en: "Person, profile." },
    users: { fr: "Équipe, utilisateurs.", en: "Team, users." },
    workflow: { fr: "Processus, flux.", en: "Process, flow." },
    wrench: { fr: "Maintenance, outil.", en: "Maintenance, tool." },
    zap: { fr: "Rapidité, énergie.", en: "Speed, energy." },
    // Icon-first UI action set (additive).
    upload: { fr: "Téléverser, importer un fichier.", en: "Upload, import a file." },
    copy: { fr: "Copier dans le presse-papier.", en: "Copy to clipboard." },
    link: { fr: "Lien, copier le lien.", en: "Link, copy link." },
    share: { fr: "Partager, diffuser.", en: "Share, distribute." },
    trash: { fr: "Supprimer, mettre à la corbeille.", en: "Delete, move to trash." },
    "more-horizontal": { fr: "Plus d'actions (menu contextuel).", en: "More actions (overflow menu)." },
    history: { fr: "Historique, versions précédentes.", en: "History, previous versions." },
    "rotate-ccw": { fr: "Rétablir, annuler la modification.", en: "Restore, revert change." },
    "user-plus": { fr: "Ajouter une personne, inviter.", en: "Add a person, invite." },
    "list-checks": { fr: "Vérifier la liste, contrôle.", en: "Review checklist, verify items." },
    // Comment surfaces (additive).
    check: { fr: "Valider, marquer comme résolu.", en: "Confirm, mark as resolved." },
    "comment-add": { fr: "Nouveau commentaire, ouvrir un fil.", en: "New comment, start a thread." },
    "panel-right": { fr: "Panneau latéral droit, vue d'ensemble.", en: "Right side panel, overview." },
    send: { fr: "Envoyer, publier.", en: "Send, post." },
    // Diagram view and editing set (additive).
    plus: { fr: "Ajouter, créer un élément.", en: "Add, create an element." },
    list: { fr: "Afficher en liste, liste des liens.", en: "Show as a list, list of links." },
    "undo-2": { fr: "Annuler la dernière action.", en: "Undo the last action." },
    "redo-2": { fr: "Rétablir l'action annulée.", en: "Redo the undone action." },
    save: { fr: "Enregistrer les modifications.", en: "Save changes." },
    pencil: { fr: "Modifier, renommer.", en: "Edit, rename." },
    shapes: { fr: "Changer le type d'un élément.", en: "Change an element's type." },
    "arrow-right": { fr: "Déplacer vers la droite, suivant.", en: "Move right, next." },
    "arrow-up": { fr: "Déplacer vers le haut, retour en haut.", en: "Move up, back to top." },
    "arrow-down": { fr: "Déplacer vers le bas.", en: "Move down." },
    move: { fr: "Poignée pour déplacer un élément.", en: "Handle for moving an element." },
    "chevron-up": { fr: "Déplier vers le haut.", en: "Expand upwards." },
    "zoom-out": { fr: "Zoom arrière, réduire la vue.", en: "Zoom out, shrink the view." },
    "zoom-in": { fr: "Zoom avant, agrandir la vue.", en: "Zoom in, enlarge the view." },
    scan: { fr: "Ajuster la vue au contenu.", en: "Fit the view to the content." },
    "maximize-2": { fr: "Afficher à la taille réelle (100 %).", en: "Show at actual size (100%)." },
    "fold-vertical": { fr: "Tout replier.", en: "Collapse all." },
    "unfold-vertical": { fr: "Tout déplier.", en: "Expand all." }
  };

  const SITE_SET_NOTE = {
    fr: "Ce registre ne porte que les 10 premiers noms ; le jeu « site marketing » est propre à Svelte (écart de parité inscrit).",
    en: "This registry carries the first 10 names only; the site marketing set is Svelte-only (recorded parity gap)."
  };

  const cell = (name: IconName): NodeSpec => ({
    el: "div",
    props: {
      style:
        "align-items:center;display:flex;flex-direction:column;gap:0.5rem;min-inline-size:6rem"
    },
    children: [
      { comp: "Icon", props: { name, size: 24 } },
      { el: "code", props: { style: "font-size:0.75rem" }, children: [name] }
    ]
  });

  const setDemo: NodeSpec[] = ICON_NAMES.map(cell);

  const sizeDemo: NodeSpec[] = [16, 18, 24, 32].map((size) => ({
    el: "div",
    props: {
      style: "align-items:center;display:flex;flex-direction:column;gap:0.5rem;min-inline-size:5rem"
    },
    children: [
      { comp: "Icon", props: { name: "layers", size } },
      { el: "code", props: { style: "font-size:0.75rem" }, children: [`size=${size}`] }
    ]
  }));

  const a11yDemo: NodeSpec[] = [
    { comp: "Icon", props: { name: "eye", size: 24, title: "Afficher le mot de passe" } },
    { comp: "Icon", props: { name: "eye-off", size: 24 } }
  ];

  const strokeDemo: NodeSpec[] = [1.5, 2.25, 3].map((strokeWidth) => ({
    el: "div",
    props: {
      style: "align-items:center;display:flex;flex-direction:column;gap:0.5rem;min-inline-size:6rem"
    },
    children: [
      { comp: "Icon", props: { name: "target", size: 28, strokeWidth } },
      {
        el: "code",
        props: { style: "font-size:0.75rem" },
        children: [`strokeWidth=${strokeWidth}`]
      }
    ]
  }));

  // Sample "Any lucide icon": built here so the file carries no literal
  // script tag sequence outside this real block (same split pattern
  // as getting-started). Only the Angular comment differs per locale.
  const glyphScriptOpen = "<" + "script>";
  const glyphScriptSetupOpen = "<" + "script setup>";
  const glyphScriptClose = "</" + "script>";

  const glyphSampleHead =
    "<!-- Svelte -->\n" +
    `${glyphScriptOpen}\n` +
    `  import { Icon } from "@sentropic/design-system-svelte";\n` +
    `  import { Rocket } from "@lucide/svelte";\n` +
    `${glyphScriptClose}\n` +
    "<Icon glyph={Rocket} size={24} />\n" +
    "\n" +
    "{/* React */}\n" +
    `import { Icon } from "@sentropic/design-system-react";\n` +
    `import { Rocket } from "lucide-react";\n` +
    "<Icon glyph={Rocket} size={24} />\n" +
    "\n" +
    "<!-- Vue -->\n" +
    `${glyphScriptSetupOpen}\n` +
    `  import { Icon } from "@sentropic/design-system-vue";\n` +
    `  import { Rocket } from "lucide-vue-next";\n` +
    `${glyphScriptClose}\n` +
    "<template>\n" +
    `  <Icon :glyph="Rocket" :size="24" />\n` +
    "</template>\n" +
    "\n";

  const glyphSampleTail =
    `import { Icon } from "@sentropic/design-system-angular";\n` +
    `import { Rocket } from "lucide";\n` +
    "\n" +
    "@Component({ imports: [Icon] /* … */ })\n" +
    "export class Example {\n" +
    "  protected readonly rocket = Rocket;\n" +
    "}\n" +
    `<!-- template : --> <st-icon [glyph]="rocket" [size]="24" />`;

  const glyphSampleFr =
    glyphSampleHead +
    `<!-- Angular (les données IconNode qu'exporte le paquet "lucide") -->\n` +
    glyphSampleTail;

  const glyphSampleEn =
    glyphSampleHead +
    `<!-- Angular (the IconNode data the "lucide" package exports) -->\n` +
    glyphSampleTail;
</script>

<div class="docs-page">
  <section class="docs-hero">
    <p class="docs-hero-kicker">
      {locale.value === "fr" ? "Composant · Autres" : "Component · Other"}
    </p>
    <div class="docs-hero-title">
      <h1>Icon</h1>
      <Badge tone="success">{locale.value === "fr" ? "Stable" : "Stable"}</Badge>
    </div>
    <p>
      {#if locale.value === "fr"}
        Le design system <strong>prescrit un seul jeu d'icônes</strong> et l'expose par
        <code>&lt;Icon&gt;</code>. Les icônes sont adressées par des <strong>noms DS</strong>
        (<code>IconName</code>), jamais par le nom d'un composant de la bibliothèque source, pour
        que la source visuelle puisse évoluer sans rupture d'API. Les noms sont
        <strong>additifs</strong> : le jeu s'étend, un nom existant ne change jamais de sens.
        Hors de ce jeu, <code>glyph</code> accepte directement une icône lucide (voir ci-dessous).
      {:else}
        The design system <strong>prescribes a single icon set</strong> and exposes it through
        <code>&lt;Icon&gt;</code>. Icons are addressed by <strong>DS-owned names</strong>
        (<code>IconName</code>), never by the underlying library's component name, so the visual
        source can evolve without breaking the public API. Names are <strong>additive</strong>: the
        set grows, an existing name never changes meaning. Beyond this set,
        <code>glyph</code> takes a lucide icon directly (see below).
      {/if}
    </p>
  </section>

  <section class="docs-section">
    <h2>{locale.value === "fr" ? "Jeu canonique" : "Canonical set"}</h2>
    <p class="section-desc">
      {#if locale.value === "fr"}
        Le jeu complet, dans l'ordre de <code>ICON_NAMES</code>. Toute icône du DS s'obtient par
        <code>name</code> ; aucun SVG manuscrit ni emoji n'est attendu dans un produit.
      {:else}
        The full set, in <code>ICON_NAMES</code> order. Every DS icon is reached through
        <code>name</code>; no hand-rolled SVG or emoji is expected in a product.
      {/if}
    </p>
    <TabbedExample
      nodes={setDemo}
      notes={{
        react: SITE_SET_NOTE[locale.value === "fr" ? "fr" : "en"],
        vue: SITE_SET_NOTE[locale.value === "fr" ? "fr" : "en"],
        angular: SITE_SET_NOTE[locale.value === "fr" ? "fr" : "en"]
      }}
      title={locale.value === "fr"
        ? `Les ${ICON_NAMES.length} noms gelés`
        : `The ${ICON_NAMES.length} frozen names`}
    />
    <table class="docs-table">
      <thead>
        <tr>
          <th>{locale.value === "fr" ? "Nom" : "Name"}</th>
          <th>{locale.value === "fr" ? "Emploi attendu" : "Intended use"}</th>
        </tr>
      </thead>
      <tbody>
        {#each ICON_NAMES as name (name)}
          <tr>
            <td><code>{name}</code></td>
            <td>{locale.value === "fr" ? MEANINGS[name].fr : MEANINGS[name].en}</td>
          </tr>
        {/each}
      </tbody>
    </table>
  </section>

  <section class="docs-section">
    <h2>
      {locale.value === "fr" ? "N'importe quelle icône lucide" : "Any lucide icon"}
    </h2>
    <p class="section-desc">
      {#if locale.value === "fr"}
        <code>name</code> garde le jeu canonique ci-dessus. Pour toute autre icône lucide, passez
        <code>glyph</code> : l'icône elle-même, importée par votre application, et non un nom en texte
        libre. Ainsi, seule l'icône utilisée est empaquetée et ajouter une icône ne demande
        jamais une nouvelle version du DS. <code>glyph</code> l'emporte sur <code>name</code> quand
        les deux sont passés ; sans aucun des deux, rien n'est rendu. Le rendu (taille, graisse,
        titre, classe et tokens de thème) est identique au chemin <code>name</code>.
      {:else}
        <code>name</code> keeps the canonical set above. For any other lucide icon, pass
        <code>glyph</code>: the icon itself, imported by your application, not a free-text
        name, so only the icon you use is bundled and adding an icon never needs a new DS
        release. <code>glyph</code> wins over <code>name</code> when both are passed; with
        neither, nothing renders. Rendering (size, stroke, title, class and theme tokens) is
        identical to the <code>name</code> path.
      {/if}
    </p>
    <pre class="icon-code"><code>{locale.value === "fr" ? glyphSampleFr : glyphSampleEn}</code></pre>
  </section>

  <section class="docs-section">
    <h2>{locale.value === "fr" ? "Taille et graisse" : "Size and stroke"}</h2>
    <p class="section-desc">
      {#if locale.value === "fr"}
        <code>size</code> vaut 18 px par défaut, la taille de glyphe en ligne standard du DS.
        L'épaisseur du trait et la couleur viennent des tokens du thème :
        <code>--st-component-icon-strokeWidth</code> (2.25 par défaut) et
        <code>--st-component-icon-color</code> (<code>currentColor</code> par défaut, l'icône suit
        la couleur du texte). Une prop <code>strokeWidth</code> l'emporte sur le token d'épaisseur,
        une couleur explicite sur le token de couleur.
      {:else}
        <code>size</code> defaults to 18 px, the DS-standard inline glyph size. Stroke width and
        colour come from the theme tokens: <code>--st-component-icon-strokeWidth</code> (2.25 by
        default) and <code>--st-component-icon-color</code> (<code>currentColor</code> by default,
        so the icon follows the text colour). A <code>strokeWidth</code> prop wins over the width
        token, an explicit colour over the colour token.
      {/if}
    </p>
    <p class="section-desc">
      {#if locale.value === "fr"}
        Pour une couleur explicite, passez la prop <code>color</code> (Svelte, React, Vue). En
        Svelte et en Vue, un attribut <code>stroke</code> passé à l'icône est écrasé par la
        bibliothèque de glyphes : il n'a aucun effet, seule <code>color</code> fonctionne. En React,
        <code>color</code> et <code>stroke</code> fonctionnent tous deux. En Angular, l'icône n'a
        pas d'API de couleur : elle suit la couleur du texte de son conteneur, ou le token.
      {:else}
        For an explicit colour, pass the <code>color</code> prop (Svelte, React, Vue). In Svelte
        and Vue, a <code>stroke</code> attribute passed to the icon is overwritten by the glyph
        library: it has no effect, only <code>color</code> works. In React, both
        <code>color</code> and <code>stroke</code> work. In Angular, the icon has no colour API: it
        follows its container's text colour, or the token.
      {/if}
    </p>
    <p class="section-desc">
      {#if locale.value === "fr"}
        Les deux règles qui lisent ces tokens vivent dans la couche CSS <code>st-icon</code>.
        Toute règle de votre application hors couche l'emporte sur elles, quelle que soit sa
        spécificité. Une règle placée dans une couche (les utilitaires Tailwind v4, toute CSS en
        <code>@layer</code>) ne l'emporte que si <code>st-icon</code> est déclarée
        <strong>avant</strong> cette couche : l'ordre des couches suit leur première apparition.
        Déclarez-la en tête de votre feuille, avant Tailwind, ou chargez la CSS du DS avant toute
        CSS en couches. Sans cela, par exemple quand la CSS du DS arrive après Tailwind (cas usuel
        des styles de composants Svelte), les tokens l'emportent sur vos utilitaires sur l'icône.
      {:else}
        The two rules that read these tokens live in the <code>st-icon</code> CSS layer. Any
        unlayered rule of your application wins over them, whatever its specificity. A rule inside
        a layer (Tailwind v4 utilities, any <code>@layer</code> CSS) only wins if
        <code>st-icon</code> is declared <strong>before</strong> that layer: layer order follows
        first appearance. Declare it at the top of your stylesheet, before Tailwind, or load the DS
        CSS before any layered CSS. Otherwise, for instance when the DS CSS comes after Tailwind
        (the usual case for Svelte component styles), the tokens win over your utilities on the
        icon.
      {/if}
    </p>
    <pre class="icon-code"><code>{`/* app.css */
@layer st-icon;
@import "tailwindcss";`}</code></pre>
    <TabbedExample nodes={sizeDemo} title={locale.value === "fr" ? "Tailles" : "Sizes"} />
    <TabbedExample nodes={strokeDemo} title={locale.value === "fr" ? "Graisses" : "Stroke widths"} />
  </section>

  <section class="docs-section">
    <h2>{locale.value === "fr" ? "Accessibilité" : "Accessibility"}</h2>
    <p class="section-desc">
      {#if locale.value === "fr"}
        Une icône <strong>porteuse de sens</strong> reçoit <code>title</code> : elle est alors
        exposée comme image avec ce nom accessible. Sans <code>title</code>, elle est
        <strong>décorative</strong> et passe en <code>aria-hidden</code> : c'est le cas par défaut,
        et le bon choix dès qu'un texte voisin porte déjà l'information.
      {:else}
        A <strong>meaningful</strong> icon takes <code>title</code>: it is then exposed as an image
        carrying that accessible name. Without <code>title</code> it is <strong>decorative</strong>
        and becomes <code>aria-hidden</code>: the default, and the right choice whenever adjacent
        text already carries the meaning.
      {/if}
    </p>
    <TabbedExample
      nodes={a11yDemo}
      title={locale.value === "fr"
        ? "Nommée (title) puis décorative"
        : "Named (title), then decorative"}
    />
    <p class="docs-demo-note">
      {locale.value === "fr"
        ? "Pour une icône cliquable, n'enveloppez pas <Icon> dans un <button> maison : utilisez IconButton, qui impose aria-label et porte les tailles/états de cible tactile du DS."
        : "For a clickable icon, do not wrap <Icon> in a hand-rolled <button>: use IconButton, which enforces aria-label and carries the DS hit-target sizes and states."}
    </p>
  </section>

  <section class="docs-section">
    <h2>{locale.value === "fr" ? "API du composant" : "Component API"}</h2>
    <table class="docs-table">
      <thead>
        <tr>
          <th>Prop</th>
          <th>Type</th>
          <th>{locale.value === "fr" ? "Défaut" : "Default"}</th>
          <th>Description</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td><code>name</code></td>
          <td><code>IconName</code></td>
          <td>{locale.value === "fr" ? "Aucune" : "None"}</td>
          <td>
            {locale.value === "fr"
              ? "Nom DS canonique de l'icône (voir le jeu ci-dessus). Exactement un de name, glyph."
              : "Canonical DS icon name (see the set above). Exactly one of name, glyph."}
          </td>
        </tr>
        <tr>
          <td><code>glyph</code></td>
          <td><code>IconGlyph</code></td>
          <td>{locale.value === "fr" ? "Aucune" : "None"}</td>
          <td>
            {locale.value === "fr"
              ? "Icône lucide quelconque importée par l'app ; l'emporte sur name. Exactement un de name, glyph."
              : "Any lucide icon imported by the app; wins over name. Exactly one of name, glyph."}
          </td>
        </tr>
        <tr>
          <td><code>size</code></td>
          <td><code>number</code></td>
          <td><code>18</code></td>
          <td>{locale.value === "fr" ? "Côté du carré, en px." : "Square side, in px."}</td>
        </tr>
        <tr>
          <td><code>strokeWidth</code></td>
          <td><code>number</code></td>
          <td><code>2.25</code></td>
          <td>
            {locale.value === "fr"
              ? "Épaisseur du trait ; absente, le token --st-component-icon-strokeWidth s'applique."
              : "Stroke width; when absent, the --st-component-icon-strokeWidth token applies."}
          </td>
        </tr>
        <tr>
          <td><code>title</code></td>
          <td><code>string</code></td>
          <td>{locale.value === "fr" ? "Aucune" : "None"}</td>
          <td>
            {locale.value === "fr"
              ? "Nom accessible ; absent, l'icône est aria-hidden."
              : "Accessible name; when absent the icon is aria-hidden."}
          </td>
        </tr>
        <tr>
          <td><code>class</code></td>
          <td><code>string</code></td>
          <td>{locale.value === "fr" ? "Aucune" : "None"}</td>
          <td>
            {locale.value === "fr"
              ? "Classe additionnelle, en plus de .st-icon."
              : "Extra class, on top of .st-icon."}
          </td>
        </tr>
      </tbody>
    </table>
    <h3 class="api-subhead">{locale.value === "fr" ? "Exports associés" : "Related exports"}</h3>
    <table class="docs-table">
      <thead>
        <tr>
          <th>Export</th>
          <th>Type</th>
          <th>Description</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td><code>IconName</code></td>
          <td><code>type</code></td>
          <td>
            {locale.value === "fr"
              ? "Union des noms canoniques ; à utiliser pour typer une prop d'icône côté produit."
              : "Union of canonical names; use it to type an icon prop in product code."}
          </td>
        </tr>
        <tr>
          <td><code>ICON_NAMES</code></td>
          <td><code>IconName[]</code></td>
          <td>
            {locale.value === "fr"
              ? "Tous les noms, ordonnés : pratique pour un sélecteur ou un catalogue."
              : "Every name, ordered: handy for a picker or a catalog."}
          </td>
        </tr>
        <tr>
          <td><code>ICONS</code></td>
          <td><code>Record&lt;IconName, Component&gt;</code></td>
          <td>
            {locale.value === "fr"
              ? "Nom → glyphe. Échappatoire bas niveau ; préférez <Icon>."
              : "Name → glyph. Low-level escape hatch; prefer <Icon>."}
          </td>
        </tr>
        <tr>
          <td><code>IconGlyph</code></td>
          <td><code>type</code></td>
          <td>
            {locale.value === "fr"
              ? "Icône lucide quelconque acceptée par glyph (composant lucide ; données IconNode en Angular)."
              : "Any lucide icon accepted by glyph (lucide component; IconNode data in Angular)."}
          </td>
        </tr>
      </tbody>
    </table>
  </section>

  <section class="docs-section">
    <h2>{locale.value === "fr" ? "Tokens CSS" : "CSS Tokens"}</h2>
    <p class="section-desc">
      {#if locale.value === "fr"}
        <code>&lt;Icon&gt;</code> lit deux tokens de composant, émis par chaque thème via
        <code>createComponent</code> (entrée <code>icon</code> du <code>foundation</code>). Par
        défaut, <code>--st-component-icon-color</code> vaut <code>currentColor</code> : la couleur se
        pilote alors par le texte du conteneur (par exemple
        <code>--st-semantic-text-secondary</code> sur un en-tête discret). Une couleur concrète
        s'applique à toutes les icônes sans couleur explicite, y compris dans les composants qui
        teintent leur icône par le texte (IconButton danger ou désactivé). Aucune valeur n'est
        validée : une couleur invalide rend le trait invisible (<code>stroke: none</code>), une
        épaisseur invalide retombe sur l'épaisseur héritée (1 px par défaut).
      {:else}
        <code>&lt;Icon&gt;</code> reads two component tokens, emitted by every theme through
        <code>createComponent</code> (the <code>icon</code> input of the <code>foundation</code>).
        By default, <code>--st-component-icon-color</code> is <code>currentColor</code>: colour is
        then driven by the container's text colour (for instance
        <code>--st-semantic-text-secondary</code> on a muted header). A concrete colour applies to
        every icon without an explicit colour, including in components that tint their icon through
        the text colour (IconButton danger or disabled). No value is validated: an invalid colour
        makes the stroke invisible (<code>stroke: none</code>), an invalid width falls back to the
        inherited width (1 px by default).
      {/if}
    </p>
    <ul class="docs-token-list">
      <li><code>--st-component-icon-strokeWidth</code></li>
      <li><code>--st-component-icon-color</code></li>
      <li><code>currentColor</code></li>
      <li><code>--st-semantic-text-primary</code></li>
      <li><code>--st-semantic-text-secondary</code></li>
    </ul>
  </section>
</div>

<style>
  .section-desc {
    color: var(--st-semantic-text-secondary);
    font-size: 1rem;
    line-height: 1.5;
    margin-bottom: 1.5rem;
    max-width: 800px;
  }

  .api-subhead {
    font-size: 1rem;
    margin: 1.5rem 0 0.5rem;
  }

  .icon-code {
    background: var(--st-semantic-surface-subtle);
    border: 1px solid var(--st-semantic-border-subtle);
    border-radius: var(--st-radius-md, 0.375rem);
    font-family: var(--st-font-mono, ui-monospace, monospace);
    font-size: 0.875rem;
    margin: 0 0 1.5rem;
    max-width: 800px;
    overflow-x: auto;
    padding: 0.75rem 1rem;
  }

  .docs-demo-note {
    color: var(--st-semantic-text-secondary);
    font-size: 0.875rem;
    margin-top: 0.75rem;
  }
</style>
