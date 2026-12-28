<script lang="ts" module>
  import type { Snippet } from "svelte";

  export interface AppHeaderProps {
    /**
     * Force le mode compact (burger). Calque la source : le burger est à GAUCHE
     * et la nav desktop est masquée quand `compact` est vrai.
     */
    compact?: boolean;
    /** État ouvert du panneau burger (contrôlé). */
    menuOpen?: boolean;
    /** Callback de bascule du burger (clic sur le bouton compact). */
    onMenuToggle?: () => void;
    /** aria-label du bouton burger. */
    menuLabel?: string;
    /**
     * Id du tiroir, partagé entre `aria-controls` (burger) et `id` (drawer).
     * Auto-généré et stable si non fourni.
     */
    drawerId?: string;
    /**
     * Marque structurée (décision actée : logo SENT + sous-titre). Rend le bloc
     * canonique « logo carré + nom + sous-titre produit » sans dupliquer de CSS
     * côté consommateur. Si le snippet `logo` est fourni, il a priorité (contrôle
     * total) ; sinon ces props produisent le bloc marque par défaut.
     */
    brandName?: string;
    /** Sous-titre produit affiché sous le nom (ex. « Design System », « dataviz »). */
    productName?: string;
    /** Source de l'image du logo carré (ex. `/SENT-logo-squared.svg`). */
    logoSrc?: string;
    /** Texte alternatif du logo (décoratif par défaut). */
    logoAlt?: string;
    /** Cible du lien de la marque. Défaut : `/`. */
    brandHref?: string;
    /** aria-label du lien de marque (sinon dérivé de `brandName` + `productName`). */
    brandLabel?: string;
    /** Logo (décision actée : logo SENT + sous-titre). Prioritaire sur `brandName`/`logoSrc`. */
    logo?: Snippet;
    /** Liens de navigation (rendus dans le <nav> desktop). */
    nav?: Snippet;
    /** Contenu à droite (typiquement LanguageToggle + IdentityMenu). */
    actions?: Snippet;
    /** Contenu du tiroir compact (nav + langue + identité en accordéon). */
    drawer?: Snippet;
    /**
     * Alignement de la nav desktop.
     * - `"start"` (défaut) : la nav occupe l'espace restant et pousse les actions à droite.
     * - `"center"` : la nav est centrée absolument entre le logo et les actions.
     */
    siteBar?: boolean;
    navLabel?: string;
    navAlign?: "start" | "center";
    /**
     * H06 : layout de la barre. `"reader"` supprime la nav desktop et le
     * burger, et rend la zone `readerContent` entre la marque et les actions.
     */
    layout?: "default" | "reader";
    /**
     * H06 : profil du header lecteur (§4.2) — hauteur, padding et mode de
     * marque. Ignoré hors `layout="reader"`.
     */
    readerProfile?: "compact" | "medium" | "wide";
    /** H06 : contenu du header lecteur (zone centrale `min-width: 0`). */
    readerContent?: Snippet;
    /** H06 : centre le contenu au profil `wide` (grille à 3 colonnes). */
    readerCentered?: boolean;
    /**
     * Mode d'affichage de la marque.
     * - `"icon"` (défaut) : si `logoSrc` → image seule ; sinon bigramme dans un carré+cercle.
     * - `"full"` : comportement complet logo + `brandName`/`productName`.
     */
    brandMode?: "icon" | "full";
    class?: string;
  }

  // Compteur module pour générer un id de tiroir stable, déterministe et
  // SSR-safe (pas de crypto). Aligné sur le pattern des 3 fw.
  let appHeaderIdCounter = 0;
  function nextAppHeaderId(): number {
    return ++appHeaderIdCounter;
  }
</script>

<script lang="ts">
  import { untrack } from "svelte";
  import { Menu, X } from "./lucide/index.js";

  let {
    compact = false,
    menuOpen = false,
    onMenuToggle,
    menuLabel = "Menu",
    drawerId,
    brandName,
    productName,
    logoSrc,
    logoAlt = "",
    brandHref = "/",
    brandLabel,
    logo,
    nav,
    actions,
    drawer,
    siteBar = false,
    navLabel = "Primary",
    navAlign = "start",
    layout = "default",
    readerProfile = "compact",
    readerContent,
    readerCentered = false,
    brandMode = "icon",
    class: className,
  }: AppHeaderProps = $props();

  // Bigramme : 2 premières initiales du brandName (ex. "Sentropic Console" → "SC").
  const brandBigramme = $derived.by(() => {
    const src = (brandName || '').trim();
    const words = src.split(/\s+/).filter(Boolean);
    if (words.length >= 2) return (words[0][0] + words[1][0]).toUpperCase();
    if (words.length === 1) return src.slice(0, 2).toUpperCase();
    return '';
  });

  // Marque par défaut : rendue ssi aucun snippet `logo` et qu'il y a au moins un
  // nom / logo / produit. Calque le bloc marque canonique du site DS.
  const hasDefaultBrand = $derived(
    !logo && Boolean(brandName || productName || logoSrc),
  );
  const resolvedBrandLabel = $derived(
    brandLabel ?? [brandName, productName].filter(Boolean).join(" "),
  );

  // H06 : en layout reader le mode marque est forcé par le profil (§4.2) —
  // logo seul en compact, logo + nom + produit sinon ; hors reader la prop
  // `brandMode` garde son comportement d'origine.
  const effectiveBrandMode = $derived(
    layout === "reader" ? (readerProfile === "compact" ? "icon" : "full") : brandMode,
  );

  // Id stable du tiroir : prop fournie sinon compteur module (SSR-safe, sans
  // crypto). Capturé une seule fois (untrack) : un id stable ne doit pas réagir.
  const resolvedDrawerId = untrack(
    () => drawerId ?? `st-appHeader-drawer-${nextAppHeaderId()}`,
  );

  const classes = () => ["st-appHeader", siteBar && "st-appHeader--siteBar", className].filter(Boolean).join(" ");
  const barClasses = () =>
    ["st-appHeader__bar", navAlign === "center" ? "st-appHeader__bar--navCenter" : null]
      .filter(Boolean)
      .join(" ");
  const navClasses = () =>
    ["st-appHeader__nav", navAlign === "center" ? "st-appHeader__nav--center" : null]
      .filter(Boolean)
      .join(" ");
</script>

<header class={classes()}>
  <div
    class={barClasses()}
    class:st-appHeader__bar--reader={layout === "reader"}
    class:st-appHeader__bar--readerCompact={layout === "reader" && readerProfile === "compact"}
    class:st-appHeader__bar--readerMedium={layout === "reader" && readerProfile === "medium"}
    class:st-appHeader__bar--readerWide={layout === "reader" && readerProfile === "wide"}
    class:st-appHeader__bar--readerCentered={layout === "reader" && readerProfile === "wide" && readerCentered}
  >
    <!-- Logo SENT à GAUCHE (+ sous-titre). -->
    {#if logo}
      <div class="st-appHeader__logo">{@render logo()}</div>
    {:else if hasDefaultBrand}
      <a class="st-appHeader__brand" href={brandHref} aria-label={resolvedBrandLabel || undefined}>
        {#if effectiveBrandMode === 'full'}
          {#if logoSrc}
            <img class="st-appHeader__brandMark" src={logoSrc} alt={logoAlt} aria-hidden={logoAlt ? undefined : "true"} />
          {/if}
          {#if brandName || productName}
            <span class="st-appHeader__brandCopy">
              {#if brandName}<span class="st-appHeader__brandName">{brandName}</span>{/if}
              {#if productName}<span class="st-appHeader__brandProduct">{productName}</span>{/if}
            </span>
          {/if}
        {:else}
          {#if logoSrc}
            <img class="st-appHeader__brandMark" src={logoSrc} alt={logoAlt} aria-hidden={logoAlt ? undefined : "true"} />
          {:else if brandBigramme}
            <span class="st-appHeader__brandIconWrap">
              <span class="st-appHeader__brandIcon" aria-hidden="true">{brandBigramme}</span>
            </span>
          {/if}
        {/if}
      </a>
    {/if}

    {#if layout === "reader"}
      <!-- H06 : header lecteur — ni nav desktop ni burger ; la zone centrale
           min-width: 0 rend readerContent, les actions ferment la barre. -->
      <div class="st-appHeader__readerContent">
        {#if readerContent}{@render readerContent()}{/if}
      </div>
      <div class="st-appHeader__actions">
        {#if actions}{@render actions()}{/if}
      </div>
    {:else if !compact}
      <!-- Nav desktop (masquée en mode compact). -->
      <nav class={navClasses()} aria-label={navLabel}>
        {#if nav}{@render nav()}{/if}
      </nav>

      <!-- Contrôles de droite (masqués en mode compact). -->
      <div class="st-appHeader__actions">
        {#if actions}{@render actions()}{/if}
      </div>
    {:else}
      <!-- Burger à l'extrême DROITE en mode compact. -->
      <div class="st-appHeader__burger">
        <button
          type="button"
          class="st-appHeader__burgerButton"
          onclick={onMenuToggle}
          aria-label={menuLabel}
          aria-expanded={menuOpen}
          aria-controls={resolvedDrawerId}
          aria-haspopup="menu"
        >
          {#if menuOpen}
            <X class="st-appHeader__burgerIcon" size={20} aria-hidden="true" />
          {:else}
            <Menu class="st-appHeader__burgerIcon" size={20} aria-hidden="true" />
          {/if}
        </button>
      </div>
    {/if}
  </div>
</header>

{#if layout === "default" && compact && menuOpen && drawer}
  <button
    type="button"
    class="st-appHeader__scrim"
    aria-label={menuLabel}
    onclick={onMenuToggle}
  ></button>
  <aside id={resolvedDrawerId} class="st-appHeader__drawer">
    {@render drawer()}
  </aside>
{/if}

<style>
  .st-appHeader {
    background: var(--st-semantic-surface-default);
    border-bottom: 1px solid var(--st-semantic-border-subtle);
    color: var(--st-semantic-text-primary);
    font-family: var(--st-font-sans);
    width: 100%;
  }

  .st-appHeader__bar {
    align-items: center;
    display: flex;
    gap: var(--st-spacing-4, 1rem);
    height: var(--st-component-appHeader-height, 3.5rem);
    justify-content: space-between;
    margin: 0;
    max-width: none;
    padding: 0 var(--st-spacing-4, 1rem);
    width: 100%;
  }

  /* Quand navAlign="center" : position relative sur la bar pour ancrer la nav. */
  .st-appHeader__bar--navCenter {
    position: relative;
  }

  /* --- H06 : layout reader (§4.2) --- */
  .st-appHeader__bar--reader {
    align-items: center;
    display: grid;
    grid-template-columns: auto minmax(0, 1fr) auto;
  }

  /* Colonnes explicites : la marque, la zone centrale, puis les actions. */
  .st-appHeader__bar--reader .st-appHeader__logo,
  .st-appHeader__bar--reader .st-appHeader__brand {
    grid-column: 1;
  }

  .st-appHeader__readerContent {
    grid-column: 2;
    min-width: 0;
  }

  .st-appHeader__bar--reader .st-appHeader__actions {
    grid-column: 3;
    /* La disposition par défaut plaque les actions à droite avec
       space-between ; en grille il faut l'équivalent, sinon en profil
       wide centré les actions restent collées à la zone centrale. */
    justify-self: end;
  }

  /* Profil compact : 3.5rem (hauteur par défaut), padding rapproché. */
  .st-appHeader__bar--readerCompact {
    gap: var(--st-spacing-2, 0.5rem);
    padding: 0 var(--st-spacing-2, 0.5rem);
  }

  /* Marque du profil compact : logo seul dans un carré de 2.75rem. */
  .st-appHeader__bar--readerCompact .st-appHeader__brand {
    justify-content: center;
    min-height: 2.75rem;
    min-width: 2.75rem;
  }

  /* Profils medium et wide : 4rem, padding standard (§4.2). */
  .st-appHeader__bar--readerMedium,
  .st-appHeader__bar--readerWide {
    --st-component-appHeader-height: 4rem;
    gap: var(--st-spacing-4, 1rem);
    padding: 0 var(--st-spacing-4, 1rem);
  }

  /* Wide centré : colonne centrale contrainte à 35rem (§4.2). */
  .st-appHeader__bar--readerCentered {
    grid-template-columns: minmax(23.75rem, 1fr) minmax(0, 35rem) minmax(23.75rem, 1fr);
  }

  .st-appHeader__nav {
    align-items: center;
    display: flex;
    flex: 1 1 auto;
    flex-wrap: wrap;
    font-size: 0.875rem;
    font-weight: 500;
    gap: var(--st-spacing-4, 1rem);
    min-width: 0;
  }

  /* Nav centrée absolument : ne participe plus au flux flex. */
  .st-appHeader__nav--center {
    flex: 0 0 auto;
    left: 50%;
    position: absolute;
    transform: translateX(-50%);
  }

  .st-appHeader__burger {
    align-items: center;
    display: flex;
    margin-left: auto;
  }

  .st-appHeader__burgerButton {
    align-items: center;
    background: transparent;
    border: 0;
    border-radius: var(--st-radius-sm, 0.375rem);
    color: var(--st-semantic-text-primary);
    cursor: pointer;
    display: inline-flex;
    justify-content: center;
    padding: var(--st-spacing-2, 0.5rem);
  }

  .st-appHeader__burgerButton:hover {
    background: var(--st-semantic-surface-subtle);
  }

  .st-appHeader__burgerButton:focus-visible {
    box-shadow: 0 0 0 2px var(--st-semantic-border-interactive);
    outline: none;
  }

  .st-appHeader__burgerIcon {
    display: block;
  }

  .st-appHeader__logo {
    align-items: center;
    display: inline-flex;
    flex: 0 0 auto;
  }

  /* --- Marque canonique (logo carré + nom + sous-titre produit) --- */
  .st-appHeader__brand {
    align-items: center;
    color: var(--st-semantic-text-primary);
    display: inline-flex;
    flex: 0 0 auto;
    gap: var(--st-spacing-3, 0.75rem);
    min-width: 0;
    text-decoration: none;
  }

  .st-appHeader__brand:hover,
  .st-appHeader__brand:focus-visible {
    text-decoration: none;
  }

  .st-appHeader__brand:focus-visible {
    border-radius: var(--st-radius-sm, 0.375rem);
    box-shadow: 0 0 0 2px var(--st-semantic-border-interactive);
    outline: none;
  }

  .st-appHeader__brandMark {
    aspect-ratio: 1;
    display: inline-block;
    flex: 0 0 auto;
    height: 2rem;
    object-fit: contain;
    width: 2rem;
  }

  .st-appHeader__brandCopy {
    display: grid;
    gap: 0.08rem;
    line-height: 1;
    min-width: 0;
  }

  .st-appHeader__brandName {
    color: var(--st-semantic-text-primary);
    font-size: 1rem;
    font-weight: 760;
  }

  .st-appHeader__brandProduct {
    color: var(--st-semantic-text-secondary);
    font-size: 0.75rem;
    font-weight: 650;
  }

  .st-appHeader__brandIconWrap {
    align-items: center;
    background: var(--st-semantic-surface-subtle);
    border-radius: var(--st-radius-sm, 0.375rem);
    display: inline-flex;
    flex: 0 0 auto;
    height: 2rem;
    justify-content: center;
    width: 2rem;
  }

  .st-appHeader__brandIcon {
    align-items: center;
    background: var(--st-semantic-action-primary);
    border-radius: var(--st-radius-pill, 9999px);
    color: var(--st-semantic-action-primaryText);
    display: inline-flex;
    font-size: 0.6875rem;
    font-weight: 700;
    height: 1.5rem;
    justify-content: center;
    width: 1.5rem;
  }

  /* --- Lien de nav canonique (pill soulignée, état actif) ---
     Classe utilitaire publiée : un consommateur l'applique sur ses <a> de nav
     (ou via le composant Link DS) pour matcher le chrome du site DS sans
     dupliquer de CSS d'application. */
  :global(.st-appHeader__navLink) {
    align-items: center;
    border-bottom: 2px solid transparent;
    border-radius: 0;
    color: var(--st-semantic-text-secondary);
    display: inline-flex;
    font-size: 0.875rem;
    gap: 0.35rem;
    line-height: 1;
    padding: 0.38rem 0.75rem;
    text-decoration: none;
    white-space: nowrap;
    transition: color var(--st-motion-fast, 120ms) ease,
      border-color var(--st-motion-fast, 120ms) ease;
  }

  :global(.st-appHeader__navLink:hover),
  :global(.st-appHeader__navLink:focus-visible) {
    color: var(--st-semantic-text-primary);
    text-decoration: none;
  }

  :global(.st-appHeader__navLink[aria-current="page"]) {
    border-bottom-color: var(--st-semantic-border-interactive);
    color: var(--st-semantic-text-primary);
    font-weight: 650;
  }

  :global(.st-appChrome__navLink--disabled),
  :global(.st-appChrome__navLink--disabled:hover),
  :global(.st-appChrome__navLink--disabled:focus-visible) {
    color: var(--st-semantic-text-disabled, var(--st-semantic-text-secondary));
    cursor: not-allowed;
    opacity: 0.56;
    pointer-events: none;
  }

  /* --- Contrôle utilitaire canonique (pill : thème / langue / icône) --- */
  :global(.st-appHeader__control) {
    align-items: center;
    background: var(--st-semantic-surface-default);
    border: 1px solid var(--st-semantic-border-subtle);
    border-radius: var(--st-radius-sm, 0.375rem);
    color: var(--st-semantic-text-secondary);
    cursor: pointer;
    display: inline-flex;
    font: inherit;
    font-size: 0.75rem;
    font-weight: 650;
    gap: 0.35rem;
    height: 2.25rem;
    line-height: 1;
    padding: 0 0.65rem;
    text-decoration: none;
    white-space: nowrap;
    transition: background-color var(--st-motion-fast, 120ms) ease,
      border-color var(--st-motion-fast, 120ms) ease,
      color var(--st-motion-fast, 120ms) ease;
  }

  :global(.st-appHeader__control:hover),
  :global(.st-appHeader__control:focus-visible),
  :global(.st-appHeader__control[aria-expanded="true"]) {
    background: var(--st-semantic-surface-subtle);
    border-color: var(--st-semantic-border-interactive);
    color: var(--st-semantic-text-primary);
    outline: none;
  }

  /* Variante mono-icône : carré (largeur = hauteur du control) */
  :global(.st-appHeader__control--icon) {
    justify-content: center;
    padding: 0;
    width: 2.25rem;
  }

  .st-appHeader__actions {
    align-items: center;
    display: flex;
    flex: 0 0 auto;
    gap: var(--st-spacing-3, 0.75rem);
  }

  .st-appHeader__scrim {
    background: transparent;
    border: 0;
    cursor: default;
    inset: 0;
    padding: 0;
    position: fixed;
    z-index: var(--st-zindex-overlay, 80);
  }

  .st-appHeader__drawer {
    background: var(--st-semantic-surface-default);
    border: 1px solid var(--st-semantic-border-subtle);
    box-shadow: var(--st-shadow-medium, 0 8px 24px rgb(15 23 42 / 0.12));
    left: 0;
    max-height: 100vh;
    overflow-x: hidden;
    overflow-y: auto;
    padding: var(--st-spacing-4, 1rem);
    position: fixed;
    top: 0;
    width: min(24rem, 92vw);
    z-index: calc(var(--st-zindex-overlay, 80) + 10);
  }

  .st-appHeader--siteBar .st-appHeader__nav { font-weight: 400; gap: var(--st-spacing-2, .5rem); }
  .st-appHeader--siteBar .st-appHeader__burgerButton,
  .st-appHeader--siteBar .st-appHeader__brand:focus-visible,
  .st-appHeader--siteBar .st-appHeader__brandIconWrap,
  .st-appHeader--siteBar :global(.st-appHeader__control) { border-radius: var(--st-radius-md, .375rem); }
  .st-appHeader--siteBar :global(.st-appHeader__navLink:hover),
  .st-appHeader--siteBar :global(.st-appHeader__navLink:focus-visible) {
    background: var(--st-semantic-surface-subtle);
    border-bottom-color: var(--st-semantic-action-primary);
  }
  .st-appHeader--siteBar :global(.st-appHeader__navLink[aria-current="page"]) {
    border-bottom-color: var(--st-semantic-action-primary);
  }
  .st-appHeader--siteBar :global(.st-appHeader__control:hover),
  .st-appHeader--siteBar :global(.st-appHeader__control:focus-visible),
  .st-appHeader--siteBar :global(.st-appHeader__control[aria-expanded="true"]) {
    border-color: var(--st-semantic-action-primary);
    box-shadow: 0 0 0 2px color-mix(in srgb, var(--st-semantic-action-primary) 14%, transparent);
  }
</style>
