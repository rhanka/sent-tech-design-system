import { NgTemplateOutlet } from "@angular/common";
import { Drawer } from "./Drawer.js";
import { Menu, type MenuActionItem } from "./Menu.js";
import { Component, TemplateRef, HostListener, Input as NgInput } from "@angular/core";

import { classNames } from "./classNames.js";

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
  target?: string;
  rel?: string;
  onClick?: (event: MouseEvent) => void;
}

export interface AppChromeThemeOption {
  id: string;
  label: string;
}

export type AppChromeColorMode = "light" | "dark" | "auto";

export type AppChromeLocale = "fr" | "en";

export interface ChromeAction {
  label: string;
  icon: string | TemplateRef<unknown>;
  count?: number;
  mobileBar?: boolean;
  indicator?: string | TemplateRef<unknown>;
  description?: string;
  opensDialog?: boolean;
  onClick?: () => void;
  items?: ChromeAction[];
}

export type AppChromeProps = {
  siteBar?: boolean;
  services?: ChromeAction[];
  mobileIdentity?: TemplateRef<unknown>;
  identity?: TemplateRef<unknown>;
  extraSelectors?: TemplateRef<unknown>;
  navAlign?: "start" | "center";
  modeLabel?: string;
  closeLabel?: string;
  brandName?: string;
  productName?: string;
  logoSrc?: string;
  logoAlt?: string;
  brandHref?: string;
  brandLabel?: string;
  nav?: AppChromeNavItem[];
  navLabel?: string;
  /** Roles de l'utilisateur courant pour filtrer les nav items gatés par rôle. */
  userRoles?: string[];
  themes?: AppChromeThemeOption[];
  theme?: string;
  onThemeChange?: (id: string) => void;
  themeLabel?: string;
  colorMode?: AppChromeColorMode;
  onColorModeChange?: (mode: AppChromeColorMode) => void;
  colorModeLabels?: { light: string; dark: string; auto: string };
  locale?: AppChromeLocale;
  onLocaleChange?: (locale: AppChromeLocale) => void;
  localeLabel?: string;
  githubHref?: string;
  githubLabel?: string;
  mobileMenuOpen?: boolean;
  onMobileMenuToggle?: () => void;
  menuLabel?: string;
  class?: string;
};

// Compteur module pour générer un id de tiroir stable, déterministe et
// SSR-safe (pas de crypto). Aligné sur le pattern des autres frameworks.
let appChromeIdCounter = 0;

@Component({
  selector: "st-app-chrome",
  standalone: true,
  imports: [Drawer, Menu, NgTemplateOutlet],
  styles: [":host { display: contents; }"],
  template: `
    <ng-template #glyph let-value>
      @if (typeof value === "string") { {{ value }} }
      @else { <ng-container [ngTemplateOutlet]="value"></ng-container> }
    </ng-template>
    <ng-template #serviceControl let-action let-id="id">
      <div class="st-appChrome__service st-appChrome__menuWrap">
        <button #trigger type="button" class="st-appHeader__control" [class.st-appChrome__iconControl]="!action.count"
          [title]="action.label" [attr.aria-label]="actionName(action)"
          [attr.aria-describedby]="action.description ? id : null"
          [attr.aria-haspopup]="action.opensDialog ? 'dialog' : null"
          [attr.aria-expanded]="action.items ? serviceMenu === action.label : null"
          (click)="toggleService(action)">
          <ng-container [ngTemplateOutlet]="glyph" [ngTemplateOutletContext]="{ $implicit: action.icon }"></ng-container>{{ action.count || '' }}
          @if (action.indicator != null) {
            <span class="st-appChrome__indicator" aria-hidden="true"><ng-container [ngTemplateOutlet]="glyph" [ngTemplateOutletContext]="{ $implicit: action.indicator }"></ng-container></span>
          }
          @if (action.description) { <span hidden [id]="id">{{ action.description }}</span> }
        </button>
        @if (action.items && serviceMenu === action.label) {
          <div class="st-appChrome__menu">
            @for (entry of action.items; track entry.label) {
              <button type="button" class="st-appChrome__menuItem"
                (click)="trigger.focus(); serviceMenu = ''; entry.onClick?.()"><ng-container [ngTemplateOutlet]="glyph" [ngTemplateOutletContext]="{ $implicit: entry.icon }"></ng-container>{{ entry.label }}</button>
            }
          </div>
        }
      </div>
    </ng-template>
    <div [attr.data-st-component]="componentName" [class]="hostClass">
      <header class="st-appHeader st-appChrome__header" [class.st-appHeader--siteBar]="bar">
        <div class="st-appHeader__bar" [class.st-appHeader__bar--navCenter]="centered">
          <!-- ── Marque (logo SENT à GAUCHE + sous-titre) ───────────────── -->
          <div class="st-appHeader__logo">
            <a class="st-appChrome__brand" [href]="brandHref" [attr.aria-label]="resolvedBrandLabel">
              @if (logoSrc) {
                <img
                  class="st-appChrome__brandMark"
                  [src]="logoSrc"
                  [alt]="logoAlt"
                  [attr.aria-hidden]="logoAlt ? null : 'true'"
                />
              }
              @if (brandName || productName) {
                <span class="st-appChrome__brandCopy">
                  @if (brandName) {
                    <span class="st-appChrome__brandName">{{ brandName }}</span>
                  }
                  @if (productName) {
                    <span class="st-appChrome__brandProduct">{{ productName }}</span>
                  }
                </span>
              }
            </a>
          </div>

          <!-- ── Nav principale ─────────────────────────────────────────── -->
          <nav class="st-appHeader__nav" [class.st-appHeader__nav--center]="centered" [attr.aria-label]="navLabel">
            @for (item of nav; track item.href) {
              @if (canShowNavItem(item) && item.titleOnly) {
                <span class="st-appChrome__documentTitle">{{ item.label }}</span>
              } @else if (canShowNavItem(item)) {
                <a
                  [class]="navLinkClass(item, 'st-appChrome__navLink st-appHeader__navLink')"
                  [attr.href]="item.disabled ? null : item.href"
                  [attr.aria-current]="item.active ? 'page' : null"
                  [attr.aria-disabled]="item.disabled ? 'true' : null"
                  [attr.aria-label]="item.ariaLabel ?? null"
                  [attr.target]="item.disabled ? null : (item.target ?? null)"
                  [attr.rel]="navRel(item) ?? null"
                  (click)="handleNavClick($event, item)"
                >{{ item.label }}</a>
              }
            }
          </nav>

          <!-- ── Actions (zone utilitaire + burger) ─────────────────────── -->
          <div class="st-appHeader__actions">
            <div class="st-appChrome__utilityNav">
              @for (action of services; track action.label) {
                <ng-container [ngTemplateOutlet]="serviceControl"
                  [ngTemplateOutletContext]="{ $implicit: action, id: drawerId + '-action-' + $index }"></ng-container>
              }
              @if (bar && extraSelectors) {
                <div class="st-appChrome__extraSelectors"><ng-container [ngTemplateOutlet]="extraSelectors"></ng-container></div>
              }
              <!-- Sélecteur de thème -->
              @if (showThemeSelector) {
                <div class="st-appChrome__themeWrap st-appChrome__menuWrap">
                  <button
                    type="button"
                    class="st-appChrome__control st-appHeader__control"
                    (click)="toggleTheme()"
                    [attr.aria-expanded]="isThemeOpen"
                    aria-haspopup="true"
                    [attr.aria-label]="themeLabel"
                  >
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">
                      <path d="M12 22a1 1 0 0 1 0-20 10 9 0 0 1 10 9 5 5 0 0 1-5 5h-2.25a1.75 1.75 0 0 0-1.4 2.8l.3.4a1.75 1.75 0 0 1-1.4 2.6z" />
                      <circle cx="13.5" cy="6.5" r="0.5" fill="currentColor" />
                      <circle cx="17.5" cy="10.5" r="0.5" fill="currentColor" />
                      <circle cx="6.5" cy="12.5" r="0.5" fill="currentColor" />
                      <circle cx="8.5" cy="7.5" r="0.5" fill="currentColor" />
                    </svg>
                    <span>{{ activeTheme?.label }}</span>
                    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false" [attr.class]="chevronClass(isThemeOpen)">
                      <path d="m6 9 6 6 6-6" />
                    </svg>
                  </button>
                  @if (isThemeOpen) {
                    <div class="st-appChrome__menu" role="menu">
                      @for (option of themes; track option.id) {
                        <button
                          type="button"
                          class="st-appChrome__menuItem"
                          [class.is-active]="theme === option.id"
                          role="menuitem"
                          (click)="pickTheme(option.id)"
                        >
                          <span class="st-appChrome__check" aria-hidden="true">@if (theme === option.id) {✓}</span>
                          <span>{{ option.label }}</span>
                        </button>
                      }
                    </div>
                  }
                </div>
              }

              <!-- Toggle mode couleur -->
              @if (showColorMode) {
                <button
                  type="button"
                  class="st-appChrome__control st-appChrome__iconControl st-appHeader__control st-appChrome__colorMode"
                  (click)="cycleColorMode()"
                  [attr.aria-label]="colorModeAriaLabel"
                >
                  @if (colorMode === 'dark') {
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">
                      <path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9" />
                    </svg>
                  } @else if (colorMode === 'light') {
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">
                      <circle cx="12" cy="12" r="4" />
                      <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41" />
                    </svg>
                  } @else {
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false" style="opacity:0.65">
                      <circle cx="12" cy="12" r="4" />
                      <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41" />
                    </svg>
                  }
                </button>
              }

              <!-- Sélecteur de langue -->
              @if (showLocaleSelector) {
                <div class="st-appChrome__localeWrap st-appChrome__menuWrap">
                  <button
                    type="button"
                    class="st-appChrome__control st-appHeader__control"
                    (click)="toggleLocale()"
                    [style.min-width]="bar ? '4.8rem' : null" [style.justify-content]="bar ? 'center' : null"
                    [attr.aria-expanded]="isLocaleOpen"
                    aria-haspopup="true"
                    [attr.aria-label]="localeLabel"
                  >
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">
                      <circle cx="12" cy="12" r="10" />
                      <path d="M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20" />
                      <path d="M2 12h20" />
                    </svg>
                    <span>{{ locale?.toUpperCase() }}</span>
                    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false" [attr.class]="chevronClass(isLocaleOpen)">
                      <path d="m6 9 6 6 6-6" />
                    </svg>
                  </button>
                  @if (isLocaleOpen) {
                    <div class="st-appChrome__menu" role="menu">
                      @for (value of localeOptions; track value) {
                        <button
                          type="button"
                          class="st-appChrome__menuItem"
                          [class.is-active]="locale === value"
                          role="menuitem"
                          (click)="pickLocale(value)"
                        >
                          <span class="st-appChrome__check" aria-hidden="true">@if (locale === value) {✓}</span>
                          <span>{{ value === 'fr' ? 'Français' : 'English' }}</span>
                        </button>
                      }
                    </div>
                  }
                </div>
              }

              <!-- Lien GitHub -->
              @if (showGithub) {
                <a
                  class="st-appChrome__control st-appChrome__iconControl st-appHeader__control"
                  [href]="githubHref"
                  rel="noreferrer"
                  target="_blank"
                  [attr.aria-label]="githubLabel"
                >
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">
                    <path d="M15 22v-4a4.8 4.8 0 0 0-1-3.5c3 0 6-2 6-5.5.08-1.25-.27-2.48-1-3.5.28-1.15.28-2.35 0-3.5 0 0-1 0-3 1.5-2.64-.5-5.36-.5-8 0C6 4 5 4 5 4c-.3 1.15-.3 2.35 0 3.5a5.4 5.4 0 0 0-1 3.5c0 3.5 3 5.5 6 5.5-.39.49-.68 1.05-.85 1.65-.17.6-.22 1.23-.15 1.85v4" />
                    <path d="M9 18c-4.51 2-5-2-7-2" />
                  </svg>
                </a>
              }
              @if (identity) {
                <div class="st-appChrome__identity"><ng-container [ngTemplateOutlet]="identity"></ng-container></div>
              }
              @if (!bar && extraSelectors) {
                <div class="st-appChrome__extraSelectors"><ng-container [ngTemplateOutlet]="extraSelectors"></ng-container></div>
              }
            </div>

            <ng-template #burger>
              <button
                type="button"
                class="st-appChrome__burgerTrigger" [class.st-appHeader__control]="bar" [class.st-appHeader__control--icon]="bar"
                (click)="toggleMobileMenu()"
                [attr.aria-expanded]="mobileMenuOpen"
                [attr.aria-controls]="drawerId"
                [attr.aria-label]="menuLabel"
              >
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">
                  <line x1="4" x2="20" y1="6" y2="6" />
                  <line x1="4" x2="20" y1="12" y2="12" />
                  <line x1="4" x2="20" y1="18" y2="18" />
                </svg>
              </button>
            </ng-template>
            @if (bar) {
              <div class="st-appChrome__phoneActions">
                @for (action of services; track action.label) {
                  @if (action.mobileBar) {
                    <ng-container [ngTemplateOutlet]="serviceControl"
                      [ngTemplateOutletContext]="{ $implicit: action, id: drawerId + '-phone-' + $index }"></ng-container>
                  }
                }
                <ng-container [ngTemplateOutlet]="burger"></ng-container>
              </div>
            } @else {
              <ng-container [ngTemplateOutlet]="burger"></ng-container>
            }
          </div>
        </div>
      </header>

      <!-- ── Tiroir mobile ──────────────────────────────────────────────── -->
      <ng-template #drawerContent>
        <nav [id]="drawerId" class="st-appChrome__drawer" [attr.aria-label]="navLabel">
          <div class="st-appChrome__drawerSection">
            @for (item of nav; track item.href) {
              @if (canShowNavItem(item)) {
                <a
                  [class]="navLinkClass(item, 'st-appChrome__drawerLink')"
                  [attr.href]="item.disabled ? null : item.href"
                  [attr.aria-current]="item.active ? 'page' : null"
                  [attr.aria-disabled]="item.disabled ? 'true' : null"
                  [attr.aria-label]="item.ariaLabel ?? null"
                  [attr.target]="item.disabled ? null : (item.target ?? null)"
                  [attr.rel]="navRel(item) ?? null"
                  (click)="handleNavClick($event, item, true)"
                >{{ item.label }}</a>
              }
            }
            @for (entry of drawerServices; track entry.label) {
              <button type="button" class="st-appChrome__drawerLink"
                (click)="toggleMobileMenu(); entry.onClick?.()"><ng-container [ngTemplateOutlet]="glyph" [ngTemplateOutletContext]="{ $implicit: entry.icon }"></ng-container>{{ actionName(entry) }}</button>
            }
          </div>

          @if (showThemeSelector) {
            <div class="st-appChrome__drawerSection">
              <span class="st-appChrome__drawerLabel">{{ themeLabel }}</span>
              <div class="st-appChrome__drawerSwitcher">
                @for (option of themes; track option.id) {
                  <button
                    type="button"
                    class="st-appChrome__drawerBtn"
                    [class.is-active]="theme === option.id"
                    (click)="pickThemeFromDrawer(option.id)"
                  >{{ option.label }}</button>
                }
              </div>
            </div>
          }

          @if (showColorMode && bar) {
            <div class="st-appChrome__drawerSection">
              <span class="st-appChrome__drawerLabel">{{ modeLabel }}</span>
              <st-menu [attr.aria-label]="modeLabel" [items]="modeItems"></st-menu>
            </div>
          } @else if (showColorMode) {
            <div class="st-appChrome__drawerSection">
              <span class="st-appChrome__drawerLabel">{{ colorModeLabels.light }} / {{ colorModeLabels.dark }}</span>
              <div class="st-appChrome__drawerSwitcher">
                @for (mode of colorModeOptions; track mode) {
                  <button
                    type="button"
                    class="st-appChrome__drawerBtn"
                    [class.is-active]="colorMode === mode"
                    (click)="selectColorMode(mode)"
                  >{{ mode === 'light' ? colorModeLabels.light : mode === 'dark' ? colorModeLabels.dark : colorModeLabels.auto }}</button>
                }
              </div>
            </div>
          }

          @if (showLocaleSelector && bar) {
            <div class="st-appChrome__drawerSection">
              <span class="st-appChrome__drawerLabel">{{ localeLabel }}</span>
              <st-menu [attr.aria-label]="localeLabel" [items]="localeItems"></st-menu>
            </div>
          } @else if (showLocaleSelector) {
            <div class="st-appChrome__drawerSection">
              <span class="st-appChrome__drawerLabel">{{ localeLabel }}</span>
              <div class="st-appChrome__drawerSwitcher">
                @for (value of localeOptions; track value) {
                  <button
                    type="button"
                    class="st-appChrome__drawerBtn"
                    [class.is-active]="locale === value"
                    (click)="pickLocaleFromDrawer(value)"
                  >{{ value === 'fr' ? 'Français' : 'English' }}</button>
                }
              </div>
            </div>
          }

          @if (showGithub) {
            <div class="st-appChrome__drawerSection">
              <a class="st-appChrome__drawerLink" [href]="githubHref" rel="noreferrer" target="_blank">{{ githubLabel }}</a>
            </div>
          }
          @if (!bar && identity) {
            <div class="st-appChrome__identity"><ng-container [ngTemplateOutlet]="identity"></ng-container></div>
          }
        </nav>
      </ng-template>
      @if (mobileMenuOpen) {
        @if (bar) {
          <st-drawer [siteBar]="true" [open]="true" [title]="menuLabel" [closeLabel]="closeLabel"
            [footer]="mobileIdentity ?? identity" (close)="toggleMobileMenu()">
            <ng-container [ngTemplateOutlet]="drawerContent"></ng-container>
            <ng-container slot="footer" [ngTemplateOutlet]="mobileIdentity ?? identity ?? null"></ng-container>
          </st-drawer>
        } @else {
          <ng-container [ngTemplateOutlet]="drawerContent"></ng-container>
        }
      }
    </div>
  `,
})
export class AppChrome {
  static readonly stComponentName = "AppChrome";
  readonly componentName = "AppChrome";
  @NgInput() siteBar = false;
  @NgInput() services?: ChromeAction[];
  @NgInput() mobileIdentity?: TemplateRef<unknown>;
  @NgInput() identity?: TemplateRef<unknown>;
  @NgInput() extraSelectors?: TemplateRef<unknown>;
  @NgInput() navAlign?: "start" | "center";
  @NgInput() modeLabel = "Appearance";
  @NgInput() closeLabel = "Close";
  @NgInput() brandName?: string = "Sentropic";
  @NgInput() productName?: string;
  @NgInput() logoSrc?: string;
  @NgInput() logoAlt?: string = "";
  @NgInput() brandHref?: string = "/";
  @NgInput() brandLabel?: string;
  @NgInput() nav: AppChromeNavItem[] = [];
  @NgInput() navLabel?: string = "Primary";
  @NgInput() userRoles: string[] = [];
  @NgInput() themes: AppChromeThemeOption[] = [];
  @NgInput() theme?: string;
  @NgInput() onThemeChange?: (id: string) => void;
  @NgInput() themeLabel?: string = "Change theme";
  @NgInput() colorMode?: AppChromeColorMode;
  @NgInput() onColorModeChange?: (mode: AppChromeColorMode) => void;
  @NgInput() colorModeLabels: { light: string; dark: string; auto: string } = {
    light: "Light mode",
    dark: "Dark mode",
    auto: "Auto mode",
  };
  @NgInput() locale?: AppChromeLocale;
  @NgInput() onLocaleChange?: (locale: AppChromeLocale) => void;
  @NgInput() localeLabel?: string = "Change language";
  @NgInput() githubHref?: string;
  @NgInput() githubLabel?: string = "GitHub";
  @NgInput() mobileMenuOpen = false;
  @NgInput() onMobileMenuToggle?: () => void;
  @NgInput() menuLabel?: string = "Menu";
  @NgInput("class") classInput?: string;

  /** Id du tiroir, stable et partagé entre `aria-controls` (burger) et `id` (drawer). */
  readonly drawerId = `st-appChrome-drawer-${++appChromeIdCounter}`;
  readonly localeOptions: AppChromeLocale[] = ["fr", "en"];
  readonly colorModeOptions: AppChromeColorMode[] = ["light", "dark", "auto"];

  serviceMenu = "";
  isThemeOpen = false;
  isLocaleOpen = false;

  get bar(): boolean {
    return this.siteBar || this.services != null || this.mobileIdentity != null;
  }

  get centered(): boolean {
    return this.navAlign === "center" || (this.navAlign == null && this.bar);
  }

  get drawerServices(): ChromeAction[] {
    return this.services?.filter(action => !action.mobileBar).flatMap(action => action.items ?? [action]) ?? [];
  }

  actionName(action: ChromeAction): string {
    return action.label + (action.count ? " (" + action.count + ")" : "");
  }

  toggleService(action: ChromeAction): void {
    this.serviceMenu = action.items && this.serviceMenu !== action.label ? action.label : "";
    action.onClick?.();
  }

  get modeItems(): MenuActionItem[] {
    return this.colorModeOptions.map(value => ({
      value, label: this.colorModeLabels[value], selected: this.colorMode === value,
      icon: this.colorMode === value ? "✓" : undefined, onClick: () => this.selectColorMode(value),
    }));
  }

  get localeItems(): MenuActionItem[] {
    return this.localeOptions.map(value => ({
      value, label: value === "fr" ? "Français" : "English", selected: this.locale === value,
      icon: this.locale === value ? "✓" : undefined, onClick: () => this.onLocaleChange?.(value),
    }));
  }

  get hostClass(): string {
    return classNames("st-appChrome", this.bar && "st-appChrome--siteBar", this.classInput);
  }

  get resolvedBrandLabel(): string | null {
    if (this.brandLabel != null) return this.brandLabel;
    const joined = [this.brandName, this.productName].filter(Boolean).join(" ");
    return joined || null;
  }

  get activeTheme(): AppChromeThemeOption | undefined {
    return this.themes.find((t) => t.id === this.theme) ?? this.themes[0];
  }

  get showThemeSelector(): boolean {
    return this.themes.length > 0;
  }

  get showColorMode(): boolean {
    return this.colorMode !== undefined;
  }

  get showLocaleSelector(): boolean {
    return this.locale !== undefined;
  }

  get showGithub(): boolean {
    return Boolean(this.githubHref);
  }

  get colorModeAriaLabel(): string {
    if (this.colorMode === "light") return this.colorModeLabels.dark;
    if (this.colorMode === "dark") return this.colorModeLabels.auto;
    return this.colorModeLabels.light;
  }

  chevronClass(open: boolean): string {
    return classNames("st-appChrome__chevron", open ? "is-rotated" : undefined);
  }

  canShowNavItem(item: AppChromeNavItem): boolean {
    const allowed = item.roles ?? (item.role ? [item.role] : []);
    return allowed.length === 0 || allowed.some((role) => this.userRoles.includes(role));
  }

  navRel(item: AppChromeNavItem): string | undefined {
    if (item.disabled) return undefined;
    return item.rel ?? (item.target === "_blank" ? "noreferrer" : undefined);
  }

  navLinkClass(item: AppChromeNavItem, base: string): string {
    return classNames(base, item.disabled ? "st-appChrome__navLink--disabled" : undefined);
  }

  handleNavClick(event: MouseEvent, item: AppChromeNavItem, closeDrawer = false): void {
    if (item.disabled) event.preventDefault();
    item.onClick?.(event);
    if (!item.disabled && closeDrawer) this.onMobileMenuToggle?.();
  }

  toggleTheme(): void {
    this.isThemeOpen = !this.isThemeOpen;
  }

  toggleLocale(): void {
    this.isLocaleOpen = !this.isLocaleOpen;
  }

  pickTheme(id: string): void {
    this.onThemeChange?.(id);
    this.isThemeOpen = false;
  }

  pickLocale(value: AppChromeLocale): void {
    this.onLocaleChange?.(value);
    this.isLocaleOpen = false;
  }

  cycleColorMode(): void {
    const next: AppChromeColorMode =
      this.colorMode === "light" ? "dark" : this.colorMode === "dark" ? "auto" : "light";
    this.onColorModeChange?.(next);
  }

  toggleMobileMenu(): void {
    this.onMobileMenuToggle?.();
  }

  pickThemeFromDrawer(id: string): void {
    this.onThemeChange?.(id);
    this.onMobileMenuToggle?.();
  }

  pickLocaleFromDrawer(value: AppChromeLocale): void {
    this.onLocaleChange?.(value);
    this.onMobileMenuToggle?.();
  }

  selectColorMode(mode: AppChromeColorMode): void {
    this.onColorModeChange?.(mode);
  }

  @HostListener("document:click", ["$event"])
  onDocumentClick(e: MouseEvent): void {
    const target = e.target as Element | null;
    if (!target?.closest(".st-appChrome__service")) this.serviceMenu = "";
    if (this.isThemeOpen && target && !target.closest(".st-appChrome__themeWrap")) this.isThemeOpen = false;
    if (this.isLocaleOpen && target && !target.closest(".st-appChrome__localeWrap")) this.isLocaleOpen = false;
  }

  @HostListener("document:keydown", ["$event"])
  onDocumentKeydown(e: KeyboardEvent): void {
    if (e.key === "Escape") {
      if (this.serviceMenu && e.target instanceof Element) {
        e.target.closest(".st-appChrome__service")?.querySelector<HTMLButtonElement>("button[aria-expanded]")?.focus();
        this.serviceMenu = "";
      }
      this.isThemeOpen = false;
      this.isLocaleOpen = false;
    }
  }
}
