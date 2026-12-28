import { Drawer } from "./Drawer.js";
import { Menu as ChoiceMenu } from "./Menu.js";
import type { AnchorHTMLAttributes, CSSProperties } from "preact";
import { useEffect, useId, useMemo, useRef, useState } from "preact/hooks";
import { AppHeader } from "./AppHeader.js";
import { classNames } from "./classNames.js";
// Side-effect: installs the options.vnode SVG presentation-attribute
// normalisation in runtime.ts. The chrome renders intrinsic inline `<svg>`
// icons (camelCase `strokeWidth`, `strokeLinecap`…); without this import a
// bundler applying `sideEffects` barrel optimisation (or a direct deep
// import) would never evaluate runtime.js and the attributes would revert to
// broken literals.
import "./runtime.js";
import type { ComponentChildren, TargetedMouseEvent } from "./runtime.js";
import { useValue } from "./signals.js";
import type { MaybeSignal } from "./signals.js";

export interface AppChromeNavItem {
  label: string;
  href: string;
  /** Marqué actif (souligné, aria-current=page). */
  active?: boolean;
  titleOnly?: boolean;
  /** Roles autorisés à voir l'item. Vide/undefined = visible par tous. */
  roles?: string[];
  /** Alias pratique pour un seul rôle autorisé. */
  role?: string;
  /** Coupe la navigation tout en gardant l'item visible/annoncé. */
  disabled?: boolean;
  ariaLabel?: string;
  target?: AnchorHTMLAttributes<HTMLAnchorElement>["target"];
  rel?: string;
  onClick?: (event: TargetedMouseEvent<HTMLAnchorElement>) => void;
}

export interface AppChromeThemeOption {
  id: string;
  label: string;
}

export type AppChromeColorMode = "light" | "dark" | "auto";
export type AppChromeLocale = "fr" | "en";

export interface ChromeAction {
  label: string;
  icon: ComponentChildren;
  count?: number;
  mobileBar?: boolean;
  indicator?: ComponentChildren;
  description?: string;
  opensDialog?: boolean;
  onClick?: () => void;
  items?: ChromeAction[];
}

export interface AppChromeProps {
  siteBar?: boolean;
  services?: ChromeAction[];
  mobileIdentity?: ComponentChildren;
  modeLabel?: string;
  closeLabel?: string;
  navAlign?: "start" | "center";
  // Marque
  brandName?: string;
  productName?: string;
  logoSrc?: string;
  logoAlt?: string;
  brandHref?: string;
  brandLabel?: string;
  // Navigation
  nav?: AppChromeNavItem[];
  navLabel?: string;
  /** Roles de l'utilisateur courant pour filtrer les nav items gatés par rôle. */
  userRoles?: string[];
  // Thème (contrôlé)
  themes?: AppChromeThemeOption[];
  theme?: MaybeSignal<string>;
  onThemeChange?: (id: string) => void;
  themeLabel?: string;
  // Mode couleur (contrôlé)
  colorMode?: MaybeSignal<AppChromeColorMode>;
  onColorModeChange?: (mode: AppChromeColorMode) => void;
  colorModeLabels?: { light: string; dark: string; auto: string };
  // Langue (contrôlé)
  locale?: MaybeSignal<AppChromeLocale>;
  onLocaleChange?: (locale: AppChromeLocale) => void;
  localeLabel?: string;
  // GitHub
  githubHref?: string;
  githubLabel?: string;
  // Identité
  identity?: ComponentChildren;
  // Contrôles additionnels
  extraSelectors?: ComponentChildren;
  // Mobile
  mobileMenuOpen?: MaybeSignal<boolean>;
  onMobileMenuToggle?: () => void;
  menuLabel?: string;
  /** A signal is accepted in the Preact build; the React emission keeps `string`. */
  className?: MaybeSignal<string>;
}

// Icônes lucide reproduites en SVG inline (mêmes paths que @lucide/svelte) pour
// conserver une parité stricte sans dépendance lucide-react.
function PaletteIcon({ size = 14 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      <path d="M12 22a1 1 0 0 1 0-20 10 9 0 0 1 10 9 5 5 0 0 1-5 5h-2.25a1.75 1.75 0 0 0-1.4 2.8l.3.4a1.75 1.75 0 0 1-1.4 2.6z" />
      <circle cx="13.5" cy="6.5" r=".5" fill="currentColor" />
      <circle cx="17.5" cy="10.5" r=".5" fill="currentColor" />
      <circle cx="6.5" cy="12.5" r=".5" fill="currentColor" />
      <circle cx="8.5" cy="7.5" r=".5" fill="currentColor" />
    </svg>
  );
}
function GlobeIcon({ size = 14 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      <circle cx="12" cy="12" r="10" />
      <path d="M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20" />
      <path d="M2 12h20" />
    </svg>
  );
}
function ChevronDownIcon({ size = 12, className }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false" className={className}>
      <path d="m6 9 6 6 6-6" />
    </svg>
  );
}
function SunIcon({ size = 16, strokeWidth = 2, style }: { size?: number; strokeWidth?: number; style?: CSSProperties }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false" style={style}>
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41" />
    </svg>
  );
}
function MoonIcon({ size = 16 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      <path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9" />
    </svg>
  );
}
function GithubIcon({ size = 16 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.1} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      <path d="M15 22v-4a4.8 4.8 0 0 0-1-3.5c3 0 6-2 6-5.5.08-1.25-.27-2.48-1-3.5.28-1.15.28-2.35 0-3.5 0 0-1 0-3 1.5-2.64-.5-5.36-.5-8 0C6 4 5 4 5 4c-.3 1.15-.3 2.35 0 3.5a5.4 5.4 0 0 0-1 3.5c0 3.5 3 5.5 6 5.5-.39.49-.68 1.05-.85 1.65-.17.6-.22 1.23-.15 1.85v4" />
      <path d="M9 18c-4.51 2-5-2-7-2" />
    </svg>
  );
}
function MenuIcon({ size = 20 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      <line x1="4" x2="20" y1="6" y2="6" />
      <line x1="4" x2="20" y1="12" y2="12" />
      <line x1="4" x2="20" y1="18" y2="18" />
    </svg>
  );
}

let appChromeIdCounter = 0;

export function AppChrome({
  siteBar, services, mobileIdentity, modeLabel = "Appearance", closeLabel = "Close", navAlign,
  brandName = "Sentropic",
  productName,
  logoSrc,
  logoAlt = "",
  brandHref = "/",
  brandLabel,
  nav = [],
  navLabel = "Primary",
  userRoles = [],
  themes = [],
  theme: themeInput,
  onThemeChange,
  themeLabel = "Change theme",
  colorMode: colorModeInput,
  onColorModeChange,
  colorModeLabels = { light: "Light mode", dark: "Dark mode", auto: "Auto mode" },
  locale: localeInput,
  onLocaleChange,
  localeLabel = "Change language",
  githubHref,
  githubLabel = "GitHub",
  identity,
  extraSelectors,
  mobileMenuOpen: mobileMenuOpenInput = false,
  onMobileMenuToggle,
  menuLabel = "Menu",
  className,
}: AppChromeProps) {
  const theme = useValue(themeInput);
  const colorMode = useValue(colorModeInput);
  const locale = useValue(localeInput);
  const mobileMenuOpen = useValue(mobileMenuOpenInput);
  const reactId = useId();
  const drawerId = useMemo(() => `st-appChrome-drawer-${++appChromeIdCounter}-${reactId}`, [reactId]);
  const bar = siteBar || services != null || mobileIdentity != null;
  const [serviceMenu, setServiceMenu] = useState("");
  const [isThemeOpen, setThemeOpen] = useState(false);
  const [isLocaleOpen, setLocaleOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isThemeOpen && !isLocaleOpen && !serviceMenu) return;
    function onDocClick(e: MouseEvent) {
      const target = e.target as Element | null;
      if (!target?.closest(".st-appChrome__service")) setServiceMenu("");
      if (target && !target.closest(".st-appChrome__themeWrap")) setThemeOpen(false);
      if (target && !target.closest(".st-appChrome__localeWrap")) setLocaleOpen(false);
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") {
        focusServiceTrigger(e.target);
        setServiceMenu("");
        setThemeOpen(false);
        setLocaleOpen(false);
      }
    }
    document.addEventListener("click", onDocClick);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("click", onDocClick);
      document.removeEventListener("keydown", onKey);
    };
  }, [isThemeOpen, isLocaleOpen, serviceMenu]);

  const activeTheme = themes.find((t) => t.id === theme) ?? themes[0];
  const showThemeSelector = themes.length > 0;
  const showColorMode = colorMode !== undefined;
  const showLocaleSelector = locale !== undefined;
  const showGithub = Boolean(githubHref);

  const colorModeAriaLabel =
    colorMode === "light" ? colorModeLabels.dark : colorMode === "dark" ? colorModeLabels.auto : colorModeLabels.light;
  function cycleColorMode() {
    const next: AppChromeColorMode = colorMode === "light" ? "dark" : colorMode === "dark" ? "auto" : "light";
    onColorModeChange?.(next);
  }

  const brand = (
    <a
      className="st-appChrome__brand"
      href={brandHref}
      aria-label={brandLabel ?? ([brandName, productName].filter(Boolean).join(" ") || undefined)}
    >
      {logoSrc ? <img className="st-appChrome__brandMark" src={logoSrc} alt={logoAlt} aria-hidden={logoAlt ? undefined : true} /> : null}
      {brandName || productName ? (
        <span className="st-appChrome__brandCopy">
          {brandName ? <span className="st-appChrome__brandName">{brandName}</span> : null}
          {productName ? <span className="st-appChrome__brandProduct">{productName}</span> : null}
        </span>
      ) : null}
    </a>
  );

  const visibleNav = nav.filter((item) => {
    const allowed = item.roles ?? (item.role ? [item.role] : []);
    return allowed.length === 0 || allowed.some((role) => userRoles.includes(role));
  });
  const renderNavLink = (item: AppChromeNavItem) => {
    if (item.titleOnly) return <span key={item.href} className="st-appChrome__documentTitle">{item.label}</span>;
    const disabled = item.disabled ?? false;
    return (
      <a
        key={item.href}
        className={classNames("st-appChrome__navLink st-appHeader__navLink", disabled ? "st-appChrome__navLink--disabled" : undefined)}
        href={disabled ? undefined : item.href}
        aria-current={item.active ? "page" : undefined}
        aria-disabled={disabled ? "true" : undefined}
        aria-label={item.ariaLabel}
        target={disabled ? undefined : item.target}
        rel={disabled ? undefined : item.rel ?? (item.target === "_blank" ? "noreferrer" : undefined)}
        onClick={(event) => {
          if (disabled) event.preventDefault();
          item.onClick?.(event);
        }}
      >
        {item.label}
      </a>
    );
  };
  const navContent = visibleNav.map(renderNavLink);

  function focusServiceTrigger(target: EventTarget | null) {
    if (!(target instanceof Element)) return;
    target.closest(".st-appChrome__service")?.querySelector<HTMLButtonElement>("button[aria-expanded]")?.focus();
  }

  function serviceControl(service: ChromeAction, index: number, phone: boolean) {
    const descriptionId = drawerId + (phone ? "-phone-" : "-action-") + index;
    const expanded = serviceMenu === service.label;
    return (
      <div key={service.label} className="st-appChrome__service st-appChrome__menuWrap">
        <button type="button" className={classNames("st-appHeader__control", !service.count && "st-appChrome__iconControl")}
          title={service.label} aria-label={service.label + (service.count ? " (" + service.count + ")" : "")}
          aria-describedby={service.description ? descriptionId : undefined}
          aria-haspopup={service.opensDialog ? "dialog" : undefined}
          aria-expanded={service.items ? expanded : undefined}
          onClick={() => { setServiceMenu(service.items && !expanded ? service.label : ""); service.onClick?.(); }}>
          {service.icon}{service.count || null}
          {service.indicator != null && <span className="st-appChrome__indicator" aria-hidden="true">{service.indicator}</span>}
          {service.description && <span hidden id={descriptionId}>{service.description}</span>}
        </button>
        {service.items && expanded && <div className="st-appChrome__menu">
          {service.items.map(entry => (
            <button type="button" key={entry.label} className="st-appChrome__menuItem"
              onClick={event => { focusServiceTrigger(event.currentTarget); setServiceMenu(""); entry.onClick?.(); }}>{entry.icon}{entry.label}</button>
          ))}
        </div>}
      </div>
    );
  }
  const extras = extraSelectors ? <div className="st-appChrome__extraSelectors">{extraSelectors}</div> : null;
  const utilityNav = (
    <div className="st-appChrome__utilityNav">
      {services?.map((service, index) => serviceControl(service, index, false))}
      {bar && extras}
      {showThemeSelector ? (
        <div className="st-appChrome__themeWrap st-appChrome__menuWrap">
          <button
            type="button"
            className="st-appChrome__control st-appHeader__control"
            onClick={() => setThemeOpen((v) => !v)}
            aria-expanded={isThemeOpen}
            aria-haspopup="true"
            aria-label={themeLabel}
          >
            <PaletteIcon />
            <span>{activeTheme?.label}</span>
            <ChevronDownIcon className={classNames("st-appChrome__chevron", isThemeOpen ? "is-rotated" : undefined)} />
          </button>
          {isThemeOpen ? (
            <div className="st-appChrome__menu" role="menu">
              {themes.map((option) => (
                <button
                  key={option.id}
                  type="button"
                  className={classNames("st-appChrome__menuItem", theme === option.id ? "is-active" : undefined)}
                  role="menuitem"
                  onClick={() => {
                    onThemeChange?.(option.id);
                    setThemeOpen(false);
                  }}
                >
                  <span className="st-appChrome__check" aria-hidden="true">{theme === option.id ? "✓" : ""}</span>
                  <span>{option.label}</span>
                </button>
              ))}
            </div>
          ) : null}
        </div>
      ) : null}

      {showColorMode ? (
        <button
          type="button"
          className="st-appChrome__control st-appChrome__iconControl st-appHeader__control st-appChrome__colorMode"
          onClick={cycleColorMode}
          aria-label={colorModeAriaLabel}
        >
          {colorMode === "dark" ? <MoonIcon /> : colorMode === "light" ? <SunIcon /> : <SunIcon strokeWidth={1.5} style={{ opacity: 0.65 }} />}
        </button>
      ) : null}

      {showLocaleSelector ? (
        <div className="st-appChrome__localeWrap st-appChrome__menuWrap">
          <button
            type="button"
            className="st-appChrome__control st-appHeader__control"
            onClick={() => setLocaleOpen((v) => !v)}
            aria-expanded={isLocaleOpen}
            aria-haspopup="true"
            style={bar ? { minWidth: "4.8rem", justifyContent: "center" } : undefined}
            aria-label={localeLabel}
          >
            <GlobeIcon />
            <span>{locale?.toUpperCase()}</span>
            <ChevronDownIcon className={classNames("st-appChrome__chevron", isLocaleOpen ? "is-rotated" : undefined)} />
          </button>
          {isLocaleOpen ? (
            <div className="st-appChrome__menu" role="menu">
              {(["fr", "en"] as AppChromeLocale[]).map((value) => (
                <button
                  key={value}
                  type="button"
                  className={classNames("st-appChrome__menuItem", locale === value ? "is-active" : undefined)}
                  role="menuitem"
                  onClick={() => {
                    onLocaleChange?.(value);
                    setLocaleOpen(false);
                  }}
                >
                  <span className="st-appChrome__check" aria-hidden="true">{locale === value ? "✓" : ""}</span>
                  <span>{value === "fr" ? "Français" : "English"}</span>
                </button>
              ))}
            </div>
          ) : null}
        </div>
      ) : null}

      {showGithub ? (
        <a
          className="st-appChrome__control st-appChrome__iconControl st-appHeader__control"
          href={githubHref}
          rel="noreferrer"
          target="_blank"
          aria-label={githubLabel}
        >
          <GithubIcon />
        </a>
      ) : null}

      {identity ? <div className="st-appChrome__identity">{identity}</div> : null}
      {!bar && extras}
    </div>
  );

  const menuTrigger = (
      <button
        type="button"
        className={classNames("st-appChrome__burgerTrigger", bar && "st-appHeader__control st-appHeader__control--icon")}
        onClick={onMobileMenuToggle}
        aria-expanded={mobileMenuOpen}
        aria-controls={drawerId}
        aria-label={menuLabel}
      >
        <MenuIcon />
      </button>
  );
  const actions = (
    <>
      {utilityNav}
      {bar ? (
        <div className="st-appChrome__phoneActions">
          {services?.filter(action => action.mobileBar).map((service, index) => serviceControl(service, index, true))}
          {menuTrigger}
        </div>
      ) : menuTrigger}
    </>
  );

  const drawerContent = mobileMenuOpen && (
    <nav id={drawerId} className="st-appChrome__drawer" aria-label={navLabel}>
      <div className="st-appChrome__drawerSection">
        {visibleNav.map((item) => {
          const disabled = item.disabled ?? false;
          return (
            <a
              key={item.href}
              className={classNames("st-appChrome__drawerLink", disabled ? "st-appChrome__navLink--disabled" : undefined)}
              href={disabled ? undefined : item.href}
              aria-current={item.active ? "page" : undefined}
              aria-disabled={disabled ? "true" : undefined}
              aria-label={item.ariaLabel}
              target={disabled ? undefined : item.target}
              rel={disabled ? undefined : item.rel ?? (item.target === "_blank" ? "noreferrer" : undefined)}
              onClick={(event) => {
                if (disabled) event.preventDefault();
                item.onClick?.(event);
                if (!disabled) onMobileMenuToggle?.();
              }}
            >
              {item.label}
            </a>
          );
        })}
        {services?.filter(service => !service.mobileBar).flatMap(service => service.items ?? [service]).map(entry => (
          <button type="button" key={entry.label} className="st-appChrome__drawerLink"
            onClick={() => { onMobileMenuToggle?.(); entry.onClick?.(); }}>
            {entry.icon}{entry.label + (entry.count ? " (" + entry.count + ")" : "")}
          </button>
        ))}
      </div>

      {showThemeSelector ? (
        <div className="st-appChrome__drawerSection">
          <span className="st-appChrome__drawerLabel">{themeLabel}</span>
          <div className="st-appChrome__drawerSwitcher">
            {themes.map((option) => (
              <button
                key={option.id}
                type="button"
                className={classNames("st-appChrome__drawerBtn", theme === option.id ? "is-active" : undefined)}
                onClick={() => {
                  onThemeChange?.(option.id);
                  onMobileMenuToggle?.();
                }}
              >
                {option.label}
              </button>
            ))}
          </div>
        </div>
      ) : null}

      {showColorMode && bar ? (
        <div className="st-appChrome__drawerSection">
          <span className="st-appChrome__drawerLabel">{modeLabel}</span>
          <ChoiceMenu aria-label={modeLabel} items={(["light", "dark", "auto"] as AppChromeColorMode[]).map(value => ({
            value, label: colorModeLabels[value], selected: colorMode === value,
            icon: colorMode === value ? "✓" : undefined, onClick: () => onColorModeChange?.(value),
          }))} />
        </div>
      ) : showColorMode ? (
        <div className="st-appChrome__drawerSection">
          <span className="st-appChrome__drawerLabel">{colorModeLabels.light} / {colorModeLabels.dark}</span>
          <div className="st-appChrome__drawerSwitcher">
            {(["light", "dark", "auto"] as AppChromeColorMode[]).map((mode) => (
              <button
                key={mode}
                type="button"
                className={classNames("st-appChrome__drawerBtn", colorMode === mode ? "is-active" : undefined)}
                onClick={() => onColorModeChange?.(mode)}
              >
                {mode === "light" ? colorModeLabels.light : mode === "dark" ? colorModeLabels.dark : colorModeLabels.auto}
              </button>
            ))}
          </div>
        </div>
      ) : null}

      {showLocaleSelector && bar ? (
        <div className="st-appChrome__drawerSection">
          <span className="st-appChrome__drawerLabel">{localeLabel}</span>
          <ChoiceMenu aria-label={localeLabel} items={(["fr", "en"] as AppChromeLocale[]).map(value => ({
            value, label: value === "fr" ? "Français" : "English", selected: locale === value,
            icon: locale === value ? "✓" : undefined, onClick: () => onLocaleChange?.(value),
          }))} />
        </div>
      ) : showLocaleSelector ? (
        <div className="st-appChrome__drawerSection">
          <span className="st-appChrome__drawerLabel">{localeLabel}</span>
          <div className="st-appChrome__drawerSwitcher">
            {(["fr", "en"] as AppChromeLocale[]).map((value) => (
              <button
                key={value}
                type="button"
                className={classNames("st-appChrome__drawerBtn", locale === value ? "is-active" : undefined)}
                onClick={() => {
                  onLocaleChange?.(value);
                  onMobileMenuToggle?.();
                }}
              >
                {value === "fr" ? "Français" : "English"}
              </button>
            ))}
          </div>
        </div>
      ) : null}

      {showGithub || (!bar && identity) ? (
        <div className="st-appChrome__drawerSection">
          {showGithub ? (
            <a className="st-appChrome__drawerLink" href={githubHref} rel="noreferrer" target="_blank">
              {githubLabel}
            </a>
          ) : null}
          {!bar && identity ? <div className="st-appChrome__identity">{identity}</div> : null}
        </div>
      ) : null}
    </nav>
  );

  return (
    <div className={classNames("st-appChrome", bar && "st-appChrome--siteBar", className)} ref={rootRef}>
      <AppHeader siteBar={bar} navAlign={navAlign ?? (bar ? "center" : "start")} navLabel={navLabel} className="st-appChrome__header" brandHref={brandHref} brandLabel={brandLabel} logo={brand} nav={navContent} actions={actions} />

      {mobileMenuOpen ? (
        bar ? (
          <Drawer siteBar open placement="right" title={menuLabel} closeLabel={closeLabel} onClose={onMobileMenuToggle}
            footer={mobileIdentity ?? identity}>{drawerContent}</Drawer>
        ) : drawerContent
      ) : null}
    </div>
  );
}
