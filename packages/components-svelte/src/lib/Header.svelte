<script lang="ts" module>
  /**
   * Identité de l'utilisateur connecté à afficher dans la zone compte du Header.
   *
   * Le composant garantit qu'une identité connectée ne se réduit JAMAIS à une
   * icône carrée nue : le nom est toujours rendu, et l'email l'accompagne quand
   * il est fourni. L'avatar utilise la photo si `avatarUrl` est présente, sinon
   * il retombe sur les `initials` (calculées depuis le nom si non fournies).
   */
  export type HeaderAccount = {
    /** Nom affiché de la personne connectée. Obligatoire : pas de carré sans nom. */
    name: string;
    /** Email optionnel, affiché sous le nom et dans le menu compte. */
    email?: string;
    /** URL de la photo de profil. Si absente, on rend les initiales. */
    avatarUrl?: string | null;
    /** Initiales explicites. Si absentes, dérivées du `name`. */
    initials?: string;
  };

  /** Dérive des initiales lisibles (max 2 lettres) à partir d'un nom complet. */
  export function deriveInitials(name: string): string {
    const parts = name
      .trim()
      .split(/\s+/)
      .filter(Boolean);
    if (parts.length === 0) return "?";
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  }
</script>

<script lang="ts">
  import type { Snippet } from "svelte";
  import type { HTMLAttributes } from "svelte/elements";

  import { bindHeader, type HostMode } from "./header-host.js";

  type HeaderProps = Omit<HTMLAttributes<HTMLElement>, "class"> & {
    title?: string;
    label?: string;
    sticky?: boolean;
    hostMode?: HostMode;
    class?: string;
    logo?: Snippet;
    navigation?: Snippet;
    actions?: Snippet;
    children?: Snippet;
    /**
     * Identité connectée (additif). Quand fourni, le Header rend une zone compte
     * complète (avatar OU initiales + nom + email + déclencheur de menu). Sans
     * cet objet, l'état « anonyme » s'affiche via le snippet `actions` du parent
     * (typiquement un CTA « Se connecter »).
     */
    account?: HeaderAccount;
    /** Texte du déclencheur de connexion rendu quand `account` est absent. */
    signInLabel?: string;
    /** Snippet du menu compte (contenu du panneau ouvert sous l'avatar). */
    accountMenu?: Snippet;
    /** Indique si le menu compte est ouvert (état contrôlé par le parent). */
    accountMenuOpen?: boolean;
    /** Callback déclenché au clic sur le bouton compte. */
    onAccountTriggerClick?: () => void;
    /** Callback déclenché au clic sur le CTA de connexion (état anonyme). */
    onSignIn?: () => void;
  };

  let {
    title,
    label = "Application header",
    sticky = true,
    hostMode = "auto",
    class: className,
    logo,
    navigation,
    actions,
    children,
    account,
    signInLabel = "Se connecter",
    accountMenu,
    accountMenuOpen = false,
    onAccountTriggerClick,
    onSignIn,
    ...rest
  }: HeaderProps = $props();

  function connectHost(element: HTMLElement, options: { mode: HostMode; hasContent: boolean }) {
    const binding = bindHeader(element);
    binding?.update(options.mode, options.hasContent);
    return {
      update(next: typeof options) { binding?.update(next.mode, next.hasContent); },
      destroy() { binding?.destroy(); },
    };
  }

  const classes = () =>
    ["st-header", sticky && "st-header--sticky", hostMode === "preserve" && "st-header--preserve", className]
      .filter(Boolean).join(" ");

  const resolvedInitials = $derived(
    account ? (account.initials?.trim() || deriveInitials(account.name)) : ""
  );
  const hasPhoto = $derived(Boolean(account?.avatarUrl));
</script>

<header
  {...rest}
  class={classes()}
  aria-label={label}
  use:connectHost={{ mode: hostMode, hasContent: Boolean(navigation || actions || children || account || onSignIn) }}
>
  <div class="st-header__leading">
    {#if logo}
      <span class="st-header__logo">{@render logo()}</span>
    {/if}
    {#if title}
      <span class="st-header__title">{title}</span>
    {/if}
  </div>
  {#if navigation}
    <nav class="st-header__navigation" aria-label="Primary">
      {@render navigation()}
    </nav>
  {/if}
  {#if actions || account || onSignIn}
    <div class="st-header__actions">
      {#if actions}
        {@render actions()}
      {/if}
      {#if account}
        <!-- État connecté : identité arbitrée. Le nom est TOUJOURS visible. -->
        <div class="st-header__account">
          <button
            type="button"
            class="st-header__account-trigger"
            aria-haspopup="menu"
            aria-expanded={accountMenuOpen}
            aria-label={`Compte de ${account.name}`}
            onclick={onAccountTriggerClick}
          >
            {#if hasPhoto}
              <span class="st-header__avatar st-header__avatar--photo" aria-hidden="true">
                <img
                  class="st-header__avatar-image"
                  src={account.avatarUrl}
                  alt=""
                />
              </span>
            {:else}
              <span class="st-header__avatar st-header__avatar--initials" aria-hidden="true">
                {resolvedInitials}
              </span>
            {/if}
            <span class="st-header__account-meta">
              <span class="st-header__account-name">{account.name}</span>
              {#if account.email}
                <span class="st-header__account-email">{account.email}</span>
              {/if}
            </span>
            <svg
              class="st-header__account-caret"
              width="12"
              height="12"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="2.4"
              stroke-linecap="round"
              stroke-linejoin="round"
              aria-hidden="true"
            >
              <polyline points="6 9 12 15 18 9" />
            </svg>
          </button>
          {#if accountMenu && accountMenuOpen}
            <div class="st-header__account-menu" role="menu" aria-label={`Menu de ${account.name}`}>
              {@render accountMenu()}
            </div>
          {/if}
        </div>
      {:else if onSignIn}
        <!-- État anonyme : CTA de connexion explicite. -->
        <button type="button" class="st-header__signin" onclick={onSignIn}>
          {signInLabel}
        </button>
      {/if}
    </div>
  {/if}
  {#if children}
    {@render children()}
  {/if}
</header>

<style>
  .st-header {
    align-items: center;
    background: var(--st-component-header-background, var(--st-semantic-surface-default));
    border-bottom: 1px solid var(--st-component-header-border, var(--st-semantic-border-subtle));
    box-shadow: var(--st-component-header-shadow, 0 1px 3px rgb(15 23 42 / 0.06));
    color: var(--st-component-header-text, var(--st-semantic-text-primary));
    display: flex;
    gap: var(--st-spacing-4, 1rem);
    height: var(--st-component-header-height, 3.5rem);
    padding: 0 var(--st-spacing-4, 1rem);
    width: 100%;
    z-index: var(--st-component-header-zIndex, 70);
  }

  .st-header--sticky {
    position: sticky;
    top: 0;
  }

  .st-header__leading {
    align-items: center;
    display: flex;
    flex: 0 0 auto;
    gap: var(--st-spacing-3, 0.75rem);
  }

  .st-header__logo {
    align-items: center;
    color: var(--st-component-header-logoText, var(--st-semantic-text-primary));
    display: inline-flex;
  }

  .st-header__title {
    color: var(--st-component-header-titleText, var(--st-semantic-text-primary));
    font-size: 0.9375rem;
    font-weight: 650;
    letter-spacing: -0.005em;
    line-height: 1.2;
  }

  .st-header__navigation {
    align-items: center;
    display: flex;
    flex: 1 1 auto;
    justify-content: center;
    min-width: 0;
  }

  .st-header__actions {
    align-items: center;
    display: flex;
    flex: 0 0 auto;
    gap: var(--st-spacing-2, 0.5rem);
    margin-left: auto;
  }

  /*
   * When no navigation snippet is provided, the actions area still flushes
   * to the right because flex:1 leading + auto margin keep the layout balanced.
   */

  /* --- Zone compte (G8) : identité connectée, jamais un carré nu --- */
  .st-header__account {
    position: relative;
  }

  .st-header__account-trigger {
    align-items: center;
    background: transparent;
    border: 1px solid var(--st-component-header-border, var(--st-semantic-border-subtle));
    border-radius: var(--st-radius-sm, 0.375rem);
    color: inherit;
    cursor: pointer;
    display: inline-flex;
    font: inherit;
    gap: var(--st-spacing-2, 0.5rem);
    max-width: 18rem;
    min-height: 2.25rem;
    padding: 0.25rem 0.5rem;
  }

  .st-header__account-trigger:hover,
  .st-header__account-trigger:focus-visible {
    background: var(--st-component-control-hoverBackground, var(--st-semantic-surface-subtle));
  }

  .st-header__account-trigger:focus-visible {
    outline: 2px solid var(--st-semantic-border-interactive, currentColor);
    outline-offset: 2px;
  }

  .st-header__avatar {
    aspect-ratio: 1;
    border-radius: var(--st-radius-sm, 0.375rem);
    flex: 0 0 auto;
    height: 2rem;
    overflow: hidden;
    width: 2rem;
  }

  .st-header__avatar--initials {
    align-items: center;
    background: var(--st-semantic-surface-subtle, #eef2f7);
    color: var(--st-semantic-text-primary, #0f172a);
    display: inline-flex;
    font-size: 0.8125rem;
    font-weight: 700;
    justify-content: center;
    letter-spacing: 0.01em;
  }

  .st-header__avatar-image {
    background: var(--st-semantic-surface-subtle, #eef2f7);
    display: block;
    height: 100%;
    object-fit: cover;
    object-position: center;
    width: 100%;
  }

  .st-header__account-meta {
    display: grid;
    gap: 0.05rem;
    min-width: 0;
    text-align: left;
  }

  .st-header__account-name {
    color: var(--st-semantic-text-primary, #0f172a);
    font-size: 0.82rem;
    font-weight: 650;
    line-height: 1.2;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .st-header__account-email {
    color: var(--st-semantic-text-secondary, #64748b);
    font-size: 0.72rem;
    line-height: 1.2;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .st-header__account-caret {
    color: var(--st-semantic-text-secondary, #64748b);
    flex: 0 0 auto;
  }

  .st-header__account-menu {
    background: var(--st-component-popover-background, var(--st-semantic-surface-raised, #ffffff));
    border: 1px solid var(--st-component-popover-border, var(--st-semantic-border-subtle, #e2e8f0));
    border-radius: var(--st-component-popover-radius, 0.5rem);
    box-shadow: var(--st-component-popover-shadow, 0 18px 45px rgb(15 23 42 / 0.18));
    color: var(--st-semantic-text-primary, #0f172a);
    display: grid;
    gap: 0.35rem;
    min-width: 14rem;
    padding: var(--st-spacing-3, 0.75rem);
    position: absolute;
    right: 0;
    top: calc(100% + var(--st-spacing-2, 0.5rem));
    z-index: var(--st-component-popover-zIndex, 80);
  }

  .st-header__signin {
    background: transparent;
    border: 1px solid transparent;
    border-radius: var(--st-radius-sm, 0.375rem);
    color: var(--st-semantic-text-link, var(--st-semantic-action-primary));
    cursor: pointer;
    font: inherit;
    font-weight: 600;
    min-height: 2.25rem;
    padding: 0 0.875rem;
  }

  .st-header__signin:hover,
  .st-header__signin:focus-visible {
    background: var(--st-component-control-hoverBackground, var(--st-semantic-surface-subtle));
    outline: none;
  }

  :global(html[data-st-host-pending] .st-header:not(.st-header--preserve)),
  :global(.st-header[data-st-header-view="pending"]),
  :global(.st-header[data-st-header-view="collapsed"]) {
    block-size: 0 !important;
    min-block-size: 0 !important;
    height: 0 !important;
    min-height: 0 !important;
    flex-shrink: 0;
    padding: 0 !important;
    border: 0 !important;
    box-shadow: none !important;
    overflow: clip !important;
    visibility: hidden !important;
  }

  :global(.st-header__page-button) {
    align-items: center;
    background: var(--st-component-header-background, var(--st-semantic-surface-default, Canvas));
    border: 1px solid var(--st-component-header-border, var(--st-semantic-border-subtle, GrayText));
    border-radius: var(--st-radius-md, 0.5rem);
    box-shadow: var(--st-component-header-shadow, 0 2px 8px rgb(0 0 0 / 0.15));
    box-sizing: border-box;
    color: var(--st-component-header-text, var(--st-semantic-text-primary, CanvasText));
    cursor: pointer;
    display: grid;
    height: 44px;
    justify-items: center;
    padding: 0;
    position: fixed;
    right: calc(12px + env(safe-area-inset-right, 0px));
    bottom: calc(12px + env(safe-area-inset-bottom, 0px));
    width: 44px;
    z-index: var(--st-component-header-zIndex, 70);
  }

  :global(.st-header__page-button:focus-visible) {
    outline: 2px solid var(--st-semantic-border-interactive, currentColor);
    outline-offset: 2px;
  }

  :global(.st-header__page-button svg) {
    width: 24px;
    height: 24px;
    fill: none;
    stroke: currentColor;
    stroke-width: 2;
    stroke-linecap: round;
  }

  :global(.st-header__page-button[aria-expanded="false"] svg path:last-child),
  :global(.st-header__page-button[aria-expanded="true"] svg path:first-child) {
    display: none;
  }

  :global(.st-header[data-st-header-view="sheet"]) {
    position: fixed;
    inset: auto calc(12px + env(safe-area-inset-right, 0px)) calc(64px + env(safe-area-inset-bottom, 0px)) auto;
    box-sizing: border-box;
    display: flex;
    flex-direction: column;
    flex-wrap: nowrap;
    align-items: stretch;
    justify-content: flex-start;
    width: max-content;
    max-width: min(24rem, calc(100vw - 24px - env(safe-area-inset-left, 0px) - env(safe-area-inset-right, 0px)));
    height: auto;
    min-height: 0;
    max-height: min(70dvh, 28rem);
    overflow: auto;
    padding: var(--st-spacing-4, 1rem);
    border: 1px solid var(--st-component-header-border, var(--st-semantic-border-subtle, GrayText));
    border-radius: var(--st-radius-md, 0.5rem);
    box-shadow: var(--st-component-popover-shadow, 0 8px 24px rgb(0 0 0 / 0.18));
  }

  :global(.st-header[data-st-header-view="sheet"] .st-header__leading) {
    display: none;
  }

  :global(.st-header[data-st-header-view="sheet"] .st-header__navigation),
  :global(.st-header[data-st-header-view="sheet"] .st-header__actions) {
    align-items: stretch;
    flex: 0 0 auto;
    flex-direction: column;
    gap: var(--st-spacing-2, 0.5rem);
    justify-content: flex-start;
    margin: 0;
  }

  :global(.st-header[data-st-header-view="sheet"] .st-header__account-menu) {
    box-sizing: border-box;
    min-width: 0;
    position: static;
    margin-block-start: var(--st-spacing-2, 0.5rem);
  }

  :global(.st-header__content) {
    display: contents;
  }

  @media (width < 1024px) {
    :global(.st-header--hosted:not([data-st-header-view="sheet"]) .st-header__navigation) {
      flex-wrap: nowrap;
      overflow-x: auto;
      justify-content: flex-start;
      white-space: nowrap;
    }
  }

  @layer st-header-print {
    @media print {
      :global(html[data-st-header-clearance]) {
        padding-block-end: 0 !important;
      }

      :global(:is(html .st-header--hosted, html .st-header[data-st-header-view], html[data-st-host-pending] .st-header:not(.st-header--preserve))) {
        position: static !important;
        background: transparent !important;
        inset: auto !important;
        display: flex !important;
        flex-flow: row nowrap !important;
        align-items: center !important;
        justify-content: flex-start !important;
        width: 100% !important;
        min-width: 0 !important;
        max-width: none !important;
        height: auto !important;
        block-size: auto !important;
        min-height: 0 !important;
        min-block-size: 0 !important;
        max-height: none !important;
        max-block-size: none !important;
        padding: 0 !important;
        border: 0 !important;
        border-radius: 0 !important;
        box-shadow: none !important;
        visibility: visible !important;
        overflow: visible !important;
      }

      :global(:is(html .st-header--hosted, html .st-header[data-st-header-view], html[data-st-host-pending] .st-header:not(.st-header--preserve)) > :not(.st-header__leading)),
      :global(html .st-header__page-button) {
        display: none !important;
      }

      :global(:is(html .st-header--hosted, html .st-header[data-st-header-view], html[data-st-host-pending] .st-header:not(.st-header--preserve)) .st-header__leading) {
        display: flex !important;
        flex-flow: row nowrap !important;
        visibility: visible !important;
      }
    }
  }
</style>
