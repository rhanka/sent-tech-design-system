import { NgTemplateOutlet } from "@angular/common";
import { Component, TemplateRef, ElementRef, HostListener, ViewChild, EventEmitter, Input as NgInput, Output } from "@angular/core";

import { classNames } from "./classNames.js";

export type IdentityUser = {
  displayName: string;
  email?: string;
  id?: string;
};

export type IdentityMenuItem = {
  label: string;
  href?: string;
  onClick?: () => void;
};

export type IdentityAction = { label: string; icon?: string | TemplateRef<unknown>; onClick: () => void };

export type IdentityMenuProps = {
  siteBar?: boolean;
  actions?: IdentityAction[];
  accountLabel?: string;
  defaultOpen?: boolean;
  size?: "default" | "touch";
  user?: IdentityUser | null;
  isAuthenticated?: boolean;
  open?: boolean;
  devicesHref?: string;
  settingsHref?: string;
  loginLabel?: string;
  devicesLabel?: string;
  settingsLabel?: string;
  logoutLabel?: string;
  variant?: "dropdown" | "accordion";
  compact?: boolean;
  extraItems?: IdentityMenuItem[];
  class?: string;
};

/** Première lettre du displayName, en majuscule (calque de la source). */
export function identityInitial(user: IdentityUser | null | undefined): string {
  const source = user?.displayName || user?.email || "U";
  return source.charAt(0).toUpperCase();
}

/** Deux initiales (1re lettre de chaque mot, jusqu'à 2 mots) pour l'avatar. */
export function identityInitials(user: IdentityUser | null | undefined): string {
  const source = user?.displayName || user?.email || "U";
  return source
    .trim()
    .split(/\s+/)
    .map((w) => w[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();
}

@Component({
  selector: "st-identity-menu",
  standalone: true,
  imports: [NgTemplateOutlet],
  styles: [":host { display: contents; }"],
  template: `
    @if (isAuthenticated && user) {
      <div
        [attr.data-st-component]="componentName"
        [class]="hostClass"
      >
        <button #trigger (keydown)="onTriggerKey($event)"
          type="button"
          class="st-identityMenu__trigger"
          aria-haspopup="menu"
          [attr.aria-expanded]="localOpen"
          [attr.aria-label]="bar ? accountName : 'Compte de ' + displayName"
          (click)="toggleOpen()"
        >
          <span class="st-identityMenu__avatar" aria-hidden="true">{{ initial }}</span>
          @if (!compact) {
            <span class="st-identityMenu__meta">
              <span class="st-identityMenu__name">{{ displayName }}</span>
              @if (variant === 'accordion' && user.email) {
                <span class="st-identityMenu__email">{{ user.email }}</span>
              }
            </span>
            <svg
              [class]="chevronClass"
              width="16"
              height="16"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="2"
              stroke-linecap="round"
              stroke-linejoin="round"
              aria-hidden="true"
            >
              <path d="m6 9 6 6 6-6" />
            </svg>
          }
        </button>
        @if (localOpen) {
          <div #menu (keydown)="onMenuKey($event)"
            class="st-identityMenu__menu"
            role="menu"
            tabindex="-1"
            [attr.aria-label]="bar ? accountName : 'Menu de ' + displayName"
          >
            @if (bar && compact) {
              <div class="st-identityMenu__summary">
                <strong class="st-identityMenu__name">{{ displayName }}</strong>
                @if (user.email) { <span class="st-identityMenu__email">{{ user.email }}</span> }
              </div>
              <div class="st-identityMenu__divider" role="separator" aria-hidden="true"></div>
            }
            @if (!bar || devicesHref) {
              <a
                [href]="devicesHref ?? '#'"
                class="st-identityMenu__item"
                role="menuitem"
                tabindex="-1"
                (click)="select()"
              >{{ devicesLabel }}</a>
            }
            @if (!bar || settingsHref) {
              <a
                [href]="settingsHref ?? '#'"
                class="st-identityMenu__item"
                role="menuitem"
                tabindex="-1"
                (click)="select()"
              >{{ settingsLabel }}</a>
            }
            @for (item of extraItems ?? []; track item.label) {
              <a
                [href]="item.href ?? '#'"
                class="st-identityMenu__item"
                role="menuitem"
                tabindex="-1"
                (click)="item.onClick && item.onClick(); select()"
              >{{ item.label }}</a>
            }
            @if (!bar) { <div class="st-identityMenu__divider" role="separator" aria-hidden="true"></div> }
            @for (action of actions; track action.label) {
              <button type="button" class="st-identityMenu__item" role="menuitem" tabindex="-1"
                (click)="select(); action.onClick()">
                @if (typeof action.icon === "string") { {{ action.icon }} }
                @else if (action.icon) { <ng-container [ngTemplateOutlet]="action.icon"></ng-container> }
                {{ action.label }}
              </button>
            }
            <button
              type="button"
              class="st-identityMenu__item" [class.st-identityMenu__item--danger]="!bar"
              role="menuitem"
              tabindex="-1"
              (click)="handleLogout()"
            >
              @if (bar) {
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <path d="m16 17 5-5-5-5M21 12H9M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/>
                </svg>
              }
              {{ logoutLabel }}
            </button>
          </div>
        }
      </div>
    } @else if (compact) {
      <button
        type="button"
        class="st-identityMenu__loginCompact"
        [class.st-identityMenu--siteBar]="bar"
        [class.st-identityMenu--touch]="size === 'touch'"
        [attr.aria-label]="loginLabel"
        (click)="loginEvent.emit()"
      >
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <circle cx="12" cy="8" r="4"/>
          <path d="M4 20c0-4 3.6-7 8-7s8 3 8 7"/>
        </svg>
      </button>
    } @else {
      <button
        type="button"
        [class]="loginClass"
        (click)="loginEvent.emit()"
      >{{ loginLabel }}</button>
    }
  `,
})
export class IdentityMenu {
  static readonly stComponentName = "IdentityMenu";
  readonly componentName = "IdentityMenu";

  @NgInput() siteBar = false;
  @NgInput() accountLabel?: string;
  @NgInput() actions?: IdentityAction[];
  @NgInput() size: "default" | "touch" = "default";
  @NgInput() defaultOpen = false;
  @NgInput() user?: IdentityUser | null = null;
  @NgInput() isAuthenticated?: boolean = false;
  @NgInput() open?: boolean;
  @NgInput() devicesHref?: string;
  @NgInput() settingsHref?: string;
  @NgInput() loginLabel = "Se connecter";
  @NgInput() devicesLabel = "Appareils";
  @NgInput() settingsLabel = "Paramètres";
  @NgInput() logoutLabel = "Se déconnecter";
  @NgInput() variant: "dropdown" | "accordion" = "dropdown";
  @NgInput() compact = false;
  @NgInput() extraItems?: IdentityMenuItem[];
  @NgInput("class") classInput?: string;

  @Output() readonly loginEvent = new EventEmitter<void>();
  @Output() readonly logoutEvent = new EventEmitter<void>();
  @Output() readonly openChange = new EventEmitter<boolean>();

  private expanded = false;
  private pendingFocus = 0;
  private menuElement?: HTMLElement;
  @ViewChild("trigger") private trigger?: ElementRef<HTMLButtonElement>;
  @ViewChild("menu") set menu(ref: ElementRef<HTMLElement> | undefined) {
    this.menuElement = ref?.nativeElement;
    if (!this.inline && this.menuElement?.ownerDocument.defaultView) {
      this.focusItem(this.pendingFocus);
      this.pendingFocus = 0;
    }
  }

  ngOnInit(): void {
    this.expanded = this.defaultOpen;
  }

  get localOpen(): boolean {
    return this.open ?? this.expanded;
  }

  get bar(): boolean {
    return this.siteBar || this.actions != null || this.accountLabel != null || this.defaultOpen;
  }

  private get inline(): boolean {
    return this.bar && this.variant === "accordion";
  }

  get accountName(): string {
    return (this.accountLabel ?? "Compte") + " · " + this.displayName;
  }

  toggleOpen(): void {
    const next = !this.localOpen;
    if (this.open === undefined) this.expanded = next;
    this.openChange.emit(next);
  }

  select(): void {
    if (this.localOpen) this.toggleOpen();
    this.trigger?.nativeElement.focus();
  }

  @HostListener("document:pointerdown", ["$event"])
  onOutside(event: PointerEvent): void {
    const root = this.trigger?.nativeElement.parentElement;
    if (this.localOpen && !this.inline && root && !root.contains(event.target as Node)) this.select();
  }

  private focusItem(index: number): void {
    const items = this.menuElement?.querySelectorAll<HTMLElement>('[role="menuitem"]');
    if (items?.length) items[(index + items.length) % items.length].focus();
  }

  onTriggerKey(event: KeyboardEvent): void {
    if (["ArrowDown", "ArrowUp", "Enter", " "].includes(event.key)) {
      event.preventDefault();
      const index = event.key === "ArrowUp" ? -1 : 0;
      if (this.localOpen) this.focusItem(index);
      else {
        this.pendingFocus = index;
        this.toggleOpen();
      }
    } else if (event.key === "Escape" && this.localOpen && !this.inline) {
      event.preventDefault();
      this.select();
    }
  }

  onMenuKey(event: KeyboardEvent): void {
    const items = Array.from(this.menuElement?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? []);
    const index = items.indexOf(event.target as HTMLElement);
    switch (event.key) {
      case "Home": this.focusItem(0); break;
      case "End": this.focusItem(-1); break;
      case "ArrowDown": this.focusItem(index + 1); break;
      case "ArrowUp": this.focusItem(index - 1); break;
      case "Tab": this.focusItem(index + (event.shiftKey ? -1 : 1)); break;
      case " ":
      case "Enter": items[index]?.click(); break;
      case "Escape":
        if (this.inline) return;
        this.select();
        break;
      default: return;
    }
    event.preventDefault();
  }

  handleLogout(): void {
    this.select();
    this.logoutEvent.emit();
  }

  get initial(): string {
    return identityInitials(this.user);
  }

  get displayName(): string {
    return this.user?.displayName || this.user?.email || "User";
  }

  get chevronClass(): string {
    return classNames(
      "st-identityMenu__chevron",
      this.localOpen ? "st-identityMenu__chevron--open" : undefined,
    );
  }

  get loginClass(): string {
    return classNames(
      "st-identityMenu__login",
      this.variant === "accordion" ? "st-identityMenu__login--accordion" : undefined,
    );
  }

  get hostClass(): string {
    return classNames(
      "st-identityMenu",
      this.bar && "st-identityMenu--siteBar",
      this.compact && this.size === "touch" && "st-identityMenu--touch",
      this.compact ? "st-identityMenu--compact" : undefined,
      this.variant === "accordion" ? "st-identityMenu--accordion" : undefined,
      this.classInput,
    );
  }
}
