<script lang="ts" module>
  import type { Snippet } from "svelte";

  /** Un lien de navigation principal du chrome. */
  export interface AppChromeNavItem {
    label: string;
    href: string;
    /** Marqué actif (souligné, aria-current=page). */
    active?: boolean;
    /** A document title in the centre of the bar. Keep the link in the phone menu. */
    titleOnly?: boolean;
    /** Roles autorisés à voir l'item. Vide/undefined = visible par tous. */
    roles?: string[];
    /** Alias pratique pour un seul rôle autorisé. */
    role?: string;
    /** Coupe la navigation tout en gardant l'item visible/annoncé. */
    disabled?: boolean;
    ariaLabel?: string;
    target?: string;
    rel?: string;
    onClick?: (event: MouseEvent) => void;
  }

  /** Une option du sélecteur de thème. */
  export interface AppChromeThemeOption {
    id: string;
    label: string;
  }

  export type AppChromeColorMode = "light" | "dark" | "auto";
  export type AppChromeLocale = "fr" | "en";

  export type ChromeAction = {
    label: string;
    icon: import("svelte").Component<any>;
    count?: number;
    /** Keep this action beside the phone menu trigger, outside the drawer. */
    mobileBar?: boolean;
    indicator?: Snippet;
    description?: string;
    opensDialog?: boolean;
    onclick?: () => void;
    items?: ChromeAction[];
  };

  export interface AppChromeProps {
    siteBar?: boolean;
    services?: ChromeAction[];
    mobileIdentity?: Snippet;
    closeLabel?: string;
    modeLabel?: string;
    // ── Marque ──────────────────────────────────────────────────────────────
    /** Nom de marque (défaut « Sentropic »). */
    brandName?: string;
    /** Sous-titre produit sous le nom (ex. « Design System », « dataviz »). */
    productName?: string;
    /** Source du logo carré (ex. `/SENT-logo-squared.svg`). */
    logoSrc?: string;
    /** Texte alternatif du logo (décoratif par défaut). */
    logoAlt?: string;
    /** Cible du lien de marque. Défaut `/`. */
    brandHref?: string;
    /** aria-label du lien de marque (sinon dérivé de brandName + productName). */
    brandLabel?: string;

    // ── Navigation ──────────────────────────────────────────────────────────
    /** Liens de nav principaux (pills soulignées + état actif). */
    nav?: AppChromeNavItem[];
    /** aria-label de la nav principale. */
    navLabel?: string;
    /** Alignement de la nav desktop, forwardé à AppHeader. */
    navAlign?: "start" | "center";
    /** Roles de l'utilisateur courant pour filtrer les nav items gatés par rôle. */
    userRoles?: string[];

    // ── Contrôle thème (contrôlé) ─────────────────────────────────────────────
    /** Options de thème. Vide => le sélecteur est masqué. */
    themes?: AppChromeThemeOption[];
    /** Id du thème actif. */
    theme?: string;
    /** Callback de changement de thème. */
    onThemeChange?: (id: string) => void;
    /** aria-label du sélecteur de thème. */
    themeLabel?: string;

    // ── Contrôle mode couleur (contrôlé) ───────────────────────────────────────
    /** Mode couleur actif. Undefined => le toggle est masqué. */
    colorMode?: AppChromeColorMode;
    /** Callback de changement (cycle light -> dark -> auto). */
    onColorModeChange?: (mode: AppChromeColorMode) => void;
    /** Libellés accessibles des 3 modes (light/dark/auto). */
    colorModeLabels?: { light: string; dark: string; auto: string };

    // ── Contrôle langue (contrôlé) ─────────────────────────────────────────────
    /** Langue active. Undefined => le sélecteur est masqué. */
    locale?: AppChromeLocale;
    /** Callback de changement de langue. */
    onLocaleChange?: (locale: AppChromeLocale) => void;
    /** aria-label du sélecteur de langue. */
    localeLabel?: string;

    // ── Lien GitHub ────────────────────────────────────────────────────────────
    /** URL du dépôt. Undefined => le lien est masqué. */
    githubHref?: string;
    /** aria-label du lien GitHub. */
    githubLabel?: string;

    // ── Identité ───────────────────────────────────────────────────────────────
    /** Zone identité à droite (IdentityMenu, bouton connexion, …). */
    identity?: Snippet;

    // ── Contrôles additionnels ─────────────────────────────────────────────────
    /** Contrôles additionnels dans la zone utilitaire. */
    extraSelectors?: Snippet;

    // ── Mobile ─────────────────────────────────────────────────────────────────
    /** État ouvert du tiroir mobile (contrôlé). */
    mobileMenuOpen?: boolean;
    /** Callback de bascule du tiroir mobile. */
    onMobileMenuToggle?: () => void;
    /** aria-label du bouton burger. */
    menuLabel?: string;

    class?: string;
  }

  let appChromeIdCounter = 0;
  function nextAppChromeId(): number {
    return ++appChromeIdCounter;
  }
</script>

<script lang="ts">
  import { untrack } from "svelte";
  import {
    Check,
    ChevronDown,
    Github,
    Globe,
    Menu,
    Moon,
    Palette,
    Sun,
  } from "./lucide/index.js";
  import Drawer from "./Drawer.svelte";
  import ChoiceMenu from "./Menu.svelte";
  import AppHeader from "./AppHeader.svelte";

  let {
    siteBar = false,
    services: providedServices,
    mobileIdentity,
    closeLabel = "Close",
    modeLabel = "Appearance",
    brandName = "Sentropic",
    productName,
    logoSrc,
    logoAlt = "",
    brandHref = "/",
    brandLabel,
    nav = [],
    navLabel = "Primary",
    navAlign,
    userRoles = [],
    themes = [],
    theme,
    onThemeChange,
    themeLabel = "Change theme",
    colorMode,
    onColorModeChange,
    colorModeLabels = { light: "Light mode", dark: "Dark mode", auto: "Auto mode" },
    locale,
    onLocaleChange,
    localeLabel = "Change language",
    githubHref,
    githubLabel = "GitHub",
    identity,
    extraSelectors,
    mobileMenuOpen = false,
    onMobileMenuToggle,
    menuLabel = "Menu",
    class: className,
  }: AppChromeProps = $props();

  const bar = $derived(siteBar || providedServices != null || !!mobileIdentity);
  const services = $derived(providedServices ?? []);
  let serviceMenu = $state("");
  const drawerServices = $derived(services.filter(service => !service.mobileBar));
  let isThemeOpen = $state(false);
  let isLocaleOpen = $state(false);

  const drawerId = untrack(() => `st-appChrome-drawer-${nextAppChromeId()}`);

  const activeTheme = $derived(themes.find((t) => t.id === theme) ?? themes[0]);
  const showThemeSelector = $derived(themes.length > 0);
  const showColorMode = $derived(colorMode !== undefined);
  const showLocaleSelector = $derived(locale !== undefined);
  const showGithub = $derived(Boolean(githubHref));
  const localeChoices: AppChromeLocale[] = ["fr", "en"];
  const colorModeChoices: AppChromeColorMode[] = ["light", "dark", "auto"];

  function pickTheme(id: string) {
    onThemeChange?.(id);
    isThemeOpen = false;
  }

  function chooseMode(value: string) {
    if (value === "auto" || value === "light" || value === "dark") onColorModeChange?.(value);
  }

  function chooseLocale(value: string) {
    if (value === "fr" || value === "en") onLocaleChange?.(value);
  }

  function pickLocale(value: AppChromeLocale) {
    onLocaleChange?.(value);
    isLocaleOpen = false;
  }

  function cycleColorMode() {
    const next: AppChromeColorMode =
      colorMode === "light" ? "dark" : colorMode === "dark" ? "auto" : "light";
    onColorModeChange?.(next);
  }

  function colorModeAriaLabel(): string {
    if (colorMode === "light") return colorModeLabels.dark;
    if (colorMode === "dark") return colorModeLabels.auto;
    return colorModeLabels.light;
  }

  const classes = () => ["st-appChrome", bar && "st-appChrome--siteBar", className].filter(Boolean).join(" ");
  const visibleNav = $derived(
    nav.filter((item) => {
      const allowed = item.roles ?? (item.role ? [item.role] : []);
      return allowed.length === 0 || allowed.some((role) => userRoles.includes(role));
    }),
  );

  function navRel(item: AppChromeNavItem): string | undefined {
    if (item.disabled) return undefined;
    return item.rel ?? (item.target === "_blank" ? "noreferrer" : undefined);
  }

  function handleNavClick(event: MouseEvent, item: AppChromeNavItem, closeDrawer = false) {
    if (item.disabled) event.preventDefault();
    item.onClick?.(event);
    if (!item.disabled && closeDrawer) onMobileMenuToggle?.();
  }

  function focusServiceTrigger(target: EventTarget | null) {
    if (!(target instanceof Element)) return;
    target.closest(".st-appChrome__service")?.querySelector<HTMLButtonElement>("button[aria-expanded]")?.focus();
  }

  function closeMenus(target: EventTarget | null) {
    const el = target as Element | null;
    if (el && !el.closest(".st-appChrome__service")) serviceMenu = "";
    if (isThemeOpen && el && !el.closest(".st-appChrome__themeWrap")) isThemeOpen = false;
    if (isLocaleOpen && el && !el.closest(".st-appChrome__localeWrap")) isLocaleOpen = false;
  }
</script>

<svelte:window
  onclick={(e) => closeMenus(e.target)}
  onkeydown={(e) => {
    if (e.key === "Escape") {
      focusServiceTrigger(e.target);
      serviceMenu = "";
      isThemeOpen = false;
      isLocaleOpen = false;
    }
  }}
/>

<!-- ── Marque ─────────────────────────────────────────────────────────────── -->
{#snippet brand()}
  <a class="st-appChrome__brand" href={brandHref} aria-label={brandLabel ?? ([brandName, productName].filter(Boolean).join(" ") || undefined)}>
    {#if logoSrc}
      <img class="st-appChrome__brandMark" src={logoSrc} alt={logoAlt} aria-hidden={logoAlt ? undefined : "true"} />
    {/if}
    {#if brandName || productName}
      <span class="st-appChrome__brandCopy">
        {#if brandName}<span class="st-appChrome__brandName">{brandName}</span>{/if}
        {#if productName}<span class="st-appChrome__brandProduct">{productName}</span>{/if}
      </span>
    {/if}
  </a>
{/snippet}

<!-- ── Nav principale ─────────────────────────────────────────────────────── -->
{#snippet navContent()}
  {#each visibleNav as item (item.href)}
    {#if item.titleOnly}
    <span class="st-appChrome__documentTitle">{item.label}</span>
    {:else}
    <a
      class="st-appChrome__navLink st-appHeader__navLink"
      class:st-appChrome__navLink--disabled={item.disabled}
      href={item.disabled ? undefined : item.href}
      aria-current={item.active ? "page" : undefined}
      aria-disabled={item.disabled ? "true" : undefined}
      aria-label={item.ariaLabel}
      target={item.disabled ? undefined : item.target}
      rel={navRel(item)}
      onclick={(event) => handleNavClick(event, item)}
    >
      {item.label}
    </a>
    {/if}
  {/each}
{/snippet}

<!-- ── Sélecteur de thème ─────────────────────────────────────────────────── -->
{#snippet themeSelector()}
  <div class="st-appChrome__themeWrap st-appChrome__menuWrap">
    <button
      type="button"
      class="st-appChrome__control st-appHeader__control"
      onclick={() => (isThemeOpen = !isThemeOpen)}
      aria-expanded={isThemeOpen}
      aria-haspopup="true"
      aria-label={themeLabel}
    >
      <Palette size={14} aria-hidden="true" />
      <span>{activeTheme?.label}</span>
      <ChevronDown size={12} class="st-appChrome__chevron {isThemeOpen ? 'is-rotated' : ''}" aria-hidden="true" />
    </button>
    {#if isThemeOpen}
      <div class="st-appChrome__menu" role="menu">
        {#each themes as option (option.id)}
          <button
            type="button"
            class="st-appChrome__menuItem"
            class:is-active={theme === option.id}
            role="menuitem"
            onclick={() => pickTheme(option.id)}
          >
            <span class="st-appChrome__check" aria-hidden="true">{#if theme === option.id}✓{/if}</span>
            <span>{option.label}</span>
          </button>
        {/each}
      </div>
    {/if}
  </div>
{/snippet}

<!-- ── Toggle mode couleur ────────────────────────────────────────────────── -->
{#snippet colorModeToggle()}
  <button
    type="button"
    class="st-appChrome__control st-appChrome__iconControl st-appHeader__control st-appChrome__colorMode"
    onclick={cycleColorMode}
    aria-label={colorModeAriaLabel()}
  >
    {#if colorMode === "dark"}
      <Moon size={16} strokeWidth={2} aria-hidden="true" />
    {:else if colorMode === "light"}
      <Sun size={16} strokeWidth={bar ? 1.5 : 2} aria-hidden="true" style={bar ? "opacity:0.65" : undefined} />
    {:else}
      <Sun size={16} strokeWidth={1.5} aria-hidden="true" style="opacity:0.65" />
    {/if}
  </button>
{/snippet}

<!-- ── Sélecteur de langue ────────────────────────────────────────────────── -->
{#snippet localeSelector()}
  <div class="st-appChrome__localeWrap st-appChrome__menuWrap">
    <button
      type="button"
      class="st-appChrome__control st-appHeader__control"
      onclick={() => (isLocaleOpen = !isLocaleOpen)}
      aria-expanded={isLocaleOpen}
      aria-haspopup="true"
      style:min-width={bar ? "4.8rem" : undefined}
      style:justify-content={bar ? "center" : undefined}
      aria-label={localeLabel}
    >
      <Globe size={14} aria-hidden="true" />
      <span>{locale?.toUpperCase()}</span>
      <ChevronDown size={12} strokeWidth={bar ? 2.35 : 2} class="st-appChrome__chevron {isLocaleOpen ? 'is-rotated' : ''}" aria-hidden="true" />
    </button>
    {#if isLocaleOpen}
      <div class="st-appChrome__menu" role="menu">
        {#each localeChoices as value (value)}
          <button
            type="button"
            class="st-appChrome__menuItem"
            class:is-active={locale === value}
            role="menuitem"
            onclick={() => pickLocale(value)}
          >
            <span class="st-appChrome__check" aria-hidden="true">{#if locale === value}✓{/if}</span>
            <span>{value === "fr" ? "Français" : "English"}</span>
          </button>
        {/each}
      </div>
    {/if}
  </div>
{/snippet}

<!-- ── Lien GitHub ────────────────────────────────────────────────────────── -->
{#snippet githubLink()}
  <a
    class="st-appChrome__control st-appChrome__iconControl st-appHeader__control"
    href={githubHref}
    rel="noreferrer"
    target="_blank"
    aria-label={githubLabel}
  >
    <Github size={16} strokeWidth={2.1} aria-hidden="true" />
  </a>
{/snippet}

<!-- ── Zone de contrôles utilitaires (droite) ─────────────────────────────── -->
{#snippet serviceControl(service: ChromeAction, descriptionId: string)}
  <div class="st-appChrome__service st-appChrome__menuWrap">
    <button type="button" class="st-appHeader__control" class:st-appChrome__iconControl={!service.count}
      title={service.label} aria-label={service.label + (service.count ? " (" + service.count + ")" : "")}
      aria-describedby={service.description ? descriptionId : undefined}
      aria-haspopup={service.opensDialog ? "dialog" : undefined}
      aria-expanded={service.items ? serviceMenu === service.label : undefined}
      onclick={() => { serviceMenu = service.items && serviceMenu !== service.label ? service.label : ""; service.onclick?.(); }}>
      <service.icon size={16} aria-hidden="true" />
      {#if service.count}{service.count}{/if}
      {#if service.indicator}<span class="st-appChrome__indicator" aria-hidden="true">{@render service.indicator()}</span>{/if}
      {#if service.description}<span hidden id={descriptionId}>{service.description}</span>{/if}
    </button>
    {#if service.items && serviceMenu === service.label}
      <div class="st-appChrome__menu">
        {#each service.items as entry}
          <button type="button" class="st-appChrome__menuItem" onclick={(event) => { focusServiceTrigger(event.currentTarget); serviceMenu = ""; entry.onclick?.(); }}>
            <entry.icon size={16} aria-hidden="true" />{entry.label}
          </button>
        {/each}
      </div>
    {/if}
  </div>
{/snippet}
{#snippet utilityNav()}
  <div class="st-appChrome__utilityNav">
    {#each services as service, index (service.label)}
      {@render serviceControl(service, drawerId + "-action-" + index)}
    {/each}
    {#if bar && extraSelectors}<div class="st-appChrome__extraSelectors">{@render extraSelectors()}</div>{/if}
    {#if showThemeSelector}{@render themeSelector()}{/if}
    {#if showColorMode}{@render colorModeToggle()}{/if}
    {#if showLocaleSelector}{@render localeSelector()}{/if}
    {#if showGithub}{@render githubLink()}{/if}
    {#if identity}<div class="st-appChrome__identity">{@render identity()}</div>{/if}
    {#if !bar && extraSelectors}<div class="st-appChrome__extraSelectors">{@render extraSelectors()}</div>{/if}
  </div>
{/snippet}

<!-- ── Actions desktop (nav + contrôles dans une barre, burger mobile) ─────── -->
{#snippet actions()}
  {@render utilityNav()}
  {#if bar}
  <div class="st-appChrome__phoneActions">
    {#each services.filter(entry => entry.mobileBar) as service, index (service.label)}
      {@render serviceControl(service, drawerId + "-phone-" + index)}
    {/each}
    <button
      type="button"
      class="st-appChrome__burgerTrigger st-appHeader__control st-appHeader__control--icon"
      onclick={onMobileMenuToggle}
      aria-expanded={mobileMenuOpen}
      aria-controls={drawerId}
      aria-label={menuLabel}
    >
      <Menu size={20} aria-hidden="true" />
    </button>
  </div>
  {:else}
  <button
    type="button"
    class="st-appChrome__burgerTrigger"
    onclick={onMobileMenuToggle}
    aria-expanded={mobileMenuOpen}
    aria-controls={drawerId}
    aria-label={menuLabel}
  >
    <Menu size={20} aria-hidden="true" />
  </button>
  {/if}
{/snippet}

<div class={classes()}>
  <AppHeader
    class="st-appChrome__header"
    brandHref={brandHref}
    brandLabel={brandLabel}
    logo={brand}
    nav={navContent}
    {navLabel}
    siteBar={bar}
    navAlign={navAlign ?? (bar ? "center" : "start")}
    actions={actions}
  />

  {#if bar}
  <Drawer siteBar open={mobileMenuOpen} side="right" title={menuLabel} {closeLabel} onclose={onMobileMenuToggle}>
    {#snippet children()}
    <nav id={drawerId} class="st-appChrome__drawer" aria-label={navLabel}>
      {#if visibleNav.length || drawerServices.length}
      <div class="st-appChrome__drawerSection">
        {#each visibleNav as item (item.href)}
          <a
            class="st-appChrome__drawerLink"
            class:st-appChrome__navLink--disabled={item.disabled}
            href={item.disabled ? undefined : item.href}
            aria-current={item.active ? "page" : undefined}
            aria-disabled={item.disabled ? "true" : undefined}
            aria-label={item.ariaLabel}
            target={item.disabled ? undefined : item.target}
            rel={navRel(item)}
            onclick={(event) => handleNavClick(event, item, true)}
          >
            {item.label}
          </a>
        {/each}
        {#each drawerServices.flatMap(service => service.items ?? [service]) as entry}
          <button class="st-appChrome__drawerLink" type="button" onclick={() => { onMobileMenuToggle?.(); entry.onclick?.(); }}>
            <entry.icon size={17} aria-hidden="true" />{entry.label + (entry.count ? " (" + entry.count + ")" : "")}
          </button>
        {/each}
      </div>
      {/if}

      {#if showThemeSelector}
        <div class="st-appChrome__drawerSection">
          <span class="st-appChrome__drawerLabel">{themeLabel}</span>
          <div class="st-appChrome__drawerSwitcher">
            {#each themes as option (option.id)}
              <button
                type="button"
                class="st-appChrome__drawerBtn"
                class:is-active={theme === option.id}
                onclick={() => { onThemeChange?.(option.id); onMobileMenuToggle?.(); }}
              >
                {option.label}
              </button>
            {/each}
          </div>
        </div>
      {/if}

      {#if showColorMode}
        <div class="st-appChrome__drawerSection">
          <span class="st-appChrome__drawerLabel">{modeLabel}</span>
          <ChoiceMenu
            label={modeLabel}
            items={colorModeChoices.map(value => ({
              label: colorModeLabels[value], value, selected: colorMode === value,
              icon: colorMode === value ? Check : undefined
            }))}
            onselect={chooseMode}
          />
        </div>
      {/if}

      {#if showLocaleSelector}
        <div class="st-appChrome__drawerSection">
          <span class="st-appChrome__drawerLabel">{localeLabel}</span>
          <ChoiceMenu
            label={localeLabel}
            items={localeChoices.map(value => ({
              label: value === "fr" ? "Français" : "English", value, selected: locale === value,
              icon: locale === value ? Check : undefined
            }))}
            onselect={chooseLocale}
          />
        </div>
      {/if}

      {#if showGithub}<a class="st-appChrome__drawerLink" href={githubHref} rel="noreferrer" target="_blank">{githubLabel}</a>{/if}
    </nav>
    {/snippet}
    {#snippet footer()}
      {#if mobileIdentity}{@render mobileIdentity()}{:else if identity}{@render identity()}{/if}
    {/snippet}
  </Drawer>
  {:else if mobileMenuOpen}
    <nav id={drawerId} class="st-appChrome__drawer" aria-label={navLabel}>
      <div class="st-appChrome__drawerSection">
        {#each visibleNav as item (item.href)}
          <a
            class="st-appChrome__drawerLink"
            class:st-appChrome__navLink--disabled={item.disabled}
            href={item.disabled ? undefined : item.href}
            aria-current={item.active ? "page" : undefined}
            aria-disabled={item.disabled ? "true" : undefined}
            aria-label={item.ariaLabel}
            target={item.disabled ? undefined : item.target}
            rel={navRel(item)}
            onclick={(event) => handleNavClick(event, item, true)}
          >
            {item.label}
          </a>
        {/each}
      </div>

      {#if showThemeSelector}
        <div class="st-appChrome__drawerSection">
          <span class="st-appChrome__drawerLabel">{themeLabel}</span>
          <div class="st-appChrome__drawerSwitcher">
            {#each themes as option (option.id)}
              <button
                type="button"
                class="st-appChrome__drawerBtn"
                class:is-active={theme === option.id}
                onclick={() => { onThemeChange?.(option.id); onMobileMenuToggle?.(); }}
              >
                {option.label}
              </button>
            {/each}
          </div>
        </div>
      {/if}

      {#if showColorMode}
        <div class="st-appChrome__drawerSection">
          <span class="st-appChrome__drawerLabel">{colorModeLabels.light} / {colorModeLabels.dark}</span>
          <div class="st-appChrome__drawerSwitcher">
            {#each colorModeChoices as mode (mode)}
              <button
                type="button"
                class="st-appChrome__drawerBtn"
                class:is-active={colorMode === mode}
                onclick={() => onColorModeChange?.(mode)}
              >
                {mode === "light" ? colorModeLabels.light : mode === "dark" ? colorModeLabels.dark : colorModeLabels.auto}
              </button>
            {/each}
          </div>
        </div>
      {/if}

      {#if showLocaleSelector}
        <div class="st-appChrome__drawerSection">
          <span class="st-appChrome__drawerLabel">{localeLabel}</span>
          <div class="st-appChrome__drawerSwitcher">
            {#each localeChoices as value (value)}
              <button
                type="button"
                class="st-appChrome__drawerBtn"
                class:is-active={locale === value}
                onclick={() => { onLocaleChange?.(value); onMobileMenuToggle?.(); }}
              >
                {value === "fr" ? "Français" : "English"}
              </button>
            {/each}
          </div>
        </div>
      {/if}

      {#if showGithub || identity}
        <div class="st-appChrome__drawerSection">
          {#if showGithub}
            <a class="st-appChrome__drawerLink" href={githubHref} rel="noreferrer" target="_blank">{githubLabel}</a>
          {/if}
          {#if identity}<div class="st-appChrome__identity">{@render identity()}</div>{/if}
        </div>
      {/if}
    </nav>
  {/if}
</div>

<style>
  .st-appChrome {
    position: sticky;
    top: 0;
    width: 100%;
    z-index: 30;
  }

  :global(.st-appChrome__header .st-appHeader__bar) {
    background: color-mix(in srgb, var(--st-semantic-surface-default) 96%, transparent);
    backdrop-filter: blur(8px);
    height: 5rem;
    max-width: none;
    padding: 0 var(--st-spacing-6, 1.5rem);
  }

  .st-appChrome__brand {
    align-items: center;
    color: var(--st-semantic-text-primary);
    display: inline-flex;
    flex: 0 0 auto;
    gap: var(--st-spacing-3, 0.75rem);
    min-width: 0;
    text-decoration: none;
  }

  .st-appChrome__brandMark {
    aspect-ratio: 1;
    display: inline-block;
    flex: 0 0 auto;
    height: 2rem;
    object-fit: contain;
    width: 2rem;
  }

  .st-appChrome__brandCopy {
    display: grid;
    gap: 0.08rem;
    line-height: 1;
    min-width: 0;
  }

  .st-appChrome__brandName {
    color: var(--st-semantic-text-primary);
    font-size: 1rem;
    font-weight: 760;
  }

  .st-appChrome__brandProduct {
    color: var(--st-semantic-text-secondary);
    font-size: 0.75rem;
    font-weight: 650;
  }

  .st-appChrome__utilityNav {
    align-items: center;
    display: flex;
    gap: var(--st-spacing-1, 0.25rem);
  }

  .st-appChrome__menuWrap {
    display: inline-block;
    position: relative;
  }

  .st-appChrome__control {
    font-size: 0.75rem;
  }

  .st-appChrome__iconControl {
    justify-content: center;
    padding: 0;
    width: 2.25rem;
  }

  .st-appChrome__chevron {
    transition: transform var(--st-motion-fast, 120ms) ease;
  }

  :global(.st-appChrome__chevron.is-rotated) {
    transform: rotate(180deg);
  }

  .st-appChrome__menu {
    background: var(--st-semantic-surface-raised, var(--st-semantic-surface-default));
    border: 1px solid var(--st-semantic-border-subtle);
    border-radius: var(--st-radius-sm, 0.375rem);
    box-shadow: var(--st-shadow-medium, 0 8px 24px rgb(15 23 42 / 0.08));
    display: flex;
    flex-direction: column;
    gap: 0.1rem;
    min-width: 8.5rem;
    padding: 0.25rem;
    position: absolute;
    right: 0;
    top: calc(100% + 4px);
    z-index: var(--st-zindex-overlay, 80);
  }

  .st-appChrome__menuItem {
    align-items: center;
    background: transparent;
    border: 0;
    border-radius: var(--st-radius-xs, 0.25rem);
    color: var(--st-semantic-text-secondary);
    cursor: pointer;
    display: flex;
    font: inherit;
    font-size: 0.82rem;
    font-weight: 550;
    gap: 0.45rem;
    padding: 0.35rem 0.65rem;
    text-align: left;
    width: 100%;
    transition: background-color var(--st-motion-fast, 120ms) ease,
      color var(--st-motion-fast, 120ms) ease;
  }

  .st-appChrome__menuItem:hover {
    background: var(--st-semantic-surface-subtle);
    color: var(--st-semantic-text-primary);
  }

  .st-appChrome__menuItem.is-active {
    color: var(--st-semantic-text-link);
    font-weight: 650;
  }

  .st-appChrome__check {
    align-items: center;
    display: inline-flex;
    font-size: 0.75rem;
    justify-content: center;
    width: 0.75rem;
  }

  .st-appChrome__burgerTrigger {
    align-items: center;
    background: transparent;
    border: 0;
    border-radius: var(--st-radius-xs, 0.25rem);
    color: var(--st-semantic-text-secondary);
    cursor: pointer;
    display: none;
    height: 2.25rem;
    justify-content: center;
    width: 2.25rem;
  }

  .st-appChrome__burgerTrigger:hover {
    background: var(--st-semantic-surface-subtle);
    color: var(--st-semantic-text-primary);
  }

  .st-appChrome__extraSelectors {
    align-items: center;
    display: flex;
    gap: var(--st-spacing-1, 0.25rem);
  }

  .st-appChrome__drawer {
    background: var(--st-semantic-surface-default);
    border-bottom: 1px solid var(--st-semantic-border-subtle);
    box-shadow: var(--st-shadow-medium, 0 10px 20px rgb(15 23 42 / 0.05));
    display: none;
    flex-direction: column;
    gap: var(--st-spacing-5, 1.25rem);
    padding: var(--st-spacing-5, 1.25rem);
  }

  .st-appChrome__drawerSection {
    display: flex;
    flex-direction: column;
    gap: var(--st-spacing-2, 0.5rem);
  }

  .st-appChrome__drawerLabel {
    color: var(--st-semantic-text-secondary);
    font-size: 0.75rem;
    font-weight: 700;
    letter-spacing: 0.05em;
    text-transform: uppercase;
  }

  .st-appChrome__drawerLink {
    align-items: center;
    border-bottom: 1px solid var(--st-semantic-border-subtle);
    color: var(--st-semantic-text-primary);
    display: inline-flex;
    font-size: 1rem;
    font-weight: 650;
    gap: 0.45rem;
    padding: 0.45rem 0;
    text-decoration: none;
  }

  .st-appChrome__drawerLink[aria-current="page"],
  .st-appChrome__drawerLink:hover {
    color: var(--st-semantic-text-link);
  }

  .st-appChrome__drawerSwitcher {
    display: flex;
    gap: var(--st-spacing-2, 0.5rem);
  }

  .st-appChrome__drawerBtn {
    background: var(--st-semantic-surface-subtle);
    border: 1px solid var(--st-semantic-border-subtle);
    border-radius: var(--st-radius-xs, 0.25rem);
    color: var(--st-semantic-text-secondary);
    cursor: pointer;
    flex: 1;
    font: inherit;
    font-size: 0.75rem;
    font-weight: 650;
    padding: 0.45rem;
  }

  .st-appChrome__drawerBtn.is-active {
    background: var(--st-semantic-border-interactive);
    border-color: var(--st-semantic-border-interactive);
    color: var(--st-semantic-text-on-emphasis, var(--st-semantic-surface-default));
  }

  /* On touch screens :hover can stick to the opener after the drawer takes
     focus. Only keyboard focus should leave a ring on these shortcuts. */
  @media (hover: none) {
    .st-appChrome__phoneActions .st-appHeader__control[aria-haspopup="dialog"]:hover:not(:focus-visible) {
      background: var(--st-semantic-surface-default);
      border-color: var(--st-semantic-border-subtle);
      box-shadow: none;
      color: var(--st-semantic-text-secondary);
    }
  }

  @media (max-width: 767px) {
    .st-appChrome__utilityNav {
      display: none;
    }

    .st-appChrome__burgerTrigger {
      display: inline-flex;
    }

    .st-appChrome__drawer {
      display: flex;
    }
  }

  @media (min-width: 768px) {
    .st-appChrome__burgerTrigger {
      display: none;
    }
  }
  .st-appChrome--siteBar { --st-component-drawer-width: min(24rem, calc(100vw - 26px)); }
  .st-appChrome--siteBar :global(.st-appChrome__header .st-appHeader__bar) { height: calc(5rem - 1px); }
  .st-appChrome--siteBar .st-appChrome__utilityNav { gap: var(--st-spacing-2, .5rem); }
  @media (any-pointer: coarse) {
    .st-appChrome--siteBar .st-appChrome__utilityNav :global(.st-appHeader__control),
    .st-appChrome--siteBar .st-appChrome__identity :global(.st-identityMenu__trigger),
    .st-appChrome--siteBar .st-appChrome__identity :global(.st-identityMenu__loginCompact) { position: relative; }
    .st-appChrome--siteBar .st-appChrome__utilityNav :global(.st-appHeader__control)::after,
    .st-appChrome--siteBar .st-appChrome__identity :global(.st-identityMenu__trigger)::after,
    .st-appChrome--siteBar .st-appChrome__identity :global(.st-identityMenu__loginCompact)::after {
      content: "";
      position: absolute;
      inset: -5px;
    }
  }
  .st-appChrome--siteBar .st-appChrome__menuWrap { display: inline-flex; }
  .st-appChrome--siteBar .st-appChrome__menu { width: max-content; }
  .st-appChrome--siteBar .st-appChrome__identity { display: flex; }
  .st-appChrome__phoneActions { display: none; align-items: center; gap: var(--st-spacing-2, .5rem); }
  .st-appChrome__indicator { position: absolute; display: flex; inset-block-start: -1px; inset-inline-end: -2px; }
  .st-appChrome__documentTitle { color: var(--st-semantic-text-primary); font-weight: 650; line-height: 1; }
  :global([data-color-mode="dark"]) .st-appChrome--siteBar .st-appChrome__brandMark { filter: brightness(0) invert(1); }
  .st-appChrome--siteBar .st-appChrome__burgerTrigger {
    position: relative;
    background: var(--st-semantic-surface-default);
    border: 1px solid var(--st-semantic-border-subtle);
    border-radius: var(--st-radius-md, .375rem);
    padding: 0;
  }
  .st-appChrome--siteBar .st-appChrome__drawer {
    background: transparent;
    border: none;
    box-shadow: none;
    padding: 0;
    display: flex;
    gap: 1rem;
    font-size: .875rem;
    --st-component-menu-fontSize: .875rem;
    --st-component-selectableRow-selectedBackground: transparent;
    --st-component-selectableRow-selectedText: var(--st-semantic-text-primary);
  }
  .st-appChrome--siteBar .st-appChrome__drawerSection { gap: .125rem; }
  .st-appChrome--siteBar .st-appChrome__drawerLink { font-size: .875rem; }

  .st-appChrome__drawer :global(.st-menu) {
    background: transparent;
    border: 0;
    border-radius: 0;
    box-shadow: none;
    max-width: none;
    padding: 0;
  }
  .st-appChrome__drawer :global(.st-menu__item) {
    flex-direction: row-reverse;
    justify-content: space-between;
    min-height: 2.25rem;
    padding: .375rem 0;
    border-radius: 0;
  }
  .st-appChrome__drawer :global(.st-menu__itemLabel) {
    flex: 1;
  }
  .st-appChrome__drawer :global(.st-menu__item:focus-visible) {
    outline: 2px solid var(--st-semantic-border-interactive);
    outline-offset: -2px;
  }
  button.st-appChrome__drawerLink {
    border: 0;
    background: transparent;
    padding: 0;
    cursor: pointer;
    min-height: 2.25rem;
    font: inherit;
  }
  @media (max-width: 767px) {
    .st-appChrome__phoneActions { display: inline-flex; }
    .st-appChrome__phoneActions .st-appHeader__control::after { content: ""; position: absolute; inset: -4px; }
    .st-appChrome__phoneActions .st-appChrome__burgerTrigger::after { inset: -5px; }
    .st-appChrome--siteBar :global(.st-appChrome__header .st-appHeader__bar) { height: calc(4rem - 1px); padding: 0 1rem; }
    .st-appChrome--siteBar :global(.st-appChrome__header .st-appHeader__nav) { display: none; }
  }
  @media (min-width: 768px) and (max-width: 1100px) {
    .st-appChrome--siteBar :global(.st-appChrome__header .st-appHeader__nav--center) {
      position: static; transform: none; flex: 1; justify-content: center; min-width: 0;
    }
    .st-appChrome--siteBar .st-appChrome__navLink { display: block; overflow: hidden; text-overflow: ellipsis; max-width: 100%; }
  }
</style>
