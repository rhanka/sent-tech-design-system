import { NgTemplateOutlet } from "@angular/common";
import { Component, EventEmitter, Input as NgInput, Output } from "@angular/core";

import { classNames } from "./classNames.js";

export type AppHeaderProps = {
  siteBar?: boolean;
  navAlign?: "start" | "center";
  navLabel?: string;
  compact?: boolean;
  menuOpen?: boolean;
  menuLabel?: string;
  /**
   * Id du tiroir, partagé entre `aria-controls` (burger) et `id` (drawer).
   * Auto-généré et stable si non fourni.
   */
  drawerId?: string;
  /**
   * Marque structurée (décision actée : logo SENT + sous-titre). Rend le bloc
   * canonique « logo carré + nom + sous-titre produit ». Si le slot `logo` est
   * fourni, il a priorité (contrôle total).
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
  class?: string;
};

let nextDrawerId = 0;

@Component({
  selector: "st-app-header",
  standalone: true,
  imports: [NgTemplateOutlet],
  template: `
    <header [attr.data-st-component]="componentName" [class]="hostClass">
      <ng-template #logo><ng-content select="[slot='logo']"></ng-content></ng-template>
      <ng-template #navigation>
        <ng-content select="[slot='navigation']"></ng-content>
        <ng-content select="[slot='nav']"></ng-content>
      </ng-template>
      <ng-template #actions><ng-content select="[slot='actions']"></ng-content></ng-template>
      @if (siteBar || navAlign || navLabel != null) {
        <div class="st-appHeader__bar" [class.st-appHeader__bar--navCenter]="navAlign === 'center'">
          <div class="st-appHeader__logo"><ng-container [ngTemplateOutlet]="logo"></ng-container></div>
          @if (compact) {
            <div class="st-appHeader__burger">
              <button type="button" class="st-appHeader__burgerButton" (click)="menuToggle.emit()"
                [attr.aria-expanded]="menuOpen" [attr.aria-controls]="drawerId"
                [attr.aria-label]="menuLabel" aria-haspopup="menu">
                <svg class="st-appHeader__burgerIcon" width="20" height="20" viewBox="0 0 24 24" fill="none"
                  stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true">
                  <path [attr.d]="menuOpen ? 'M18 6 6 18M6 6l12 12' : 'M4 5h16M4 12h16M4 19h16'" />
                </svg>
              </button>
            </div>
          } @else {
            <nav class="st-appHeader__nav" [class.st-appHeader__nav--center]="navAlign === 'center'"
              [attr.aria-label]="navLabel ?? 'Primary'">
              <ng-container [ngTemplateOutlet]="navigation"></ng-container>
            </nav>
            <div class="st-appHeader__actions"><ng-container [ngTemplateOutlet]="actions"></ng-container></div>
          }
        </div>
      } @else {
        <ng-container [ngTemplateOutlet]="logo"></ng-container>
        <ng-container [ngTemplateOutlet]="navigation"></ng-container>
        <ng-container [ngTemplateOutlet]="actions"></ng-container>
      }
      <ng-content></ng-content>
    </header>
    @if ((siteBar || navAlign || navLabel != null) && compact && menuOpen) {
      <button type="button" class="st-appHeader__scrim" [attr.aria-label]="menuLabel" (click)="menuToggle.emit()"></button>
      <aside class="st-appHeader__drawer" [id]="drawerId"><ng-content select="[slot='drawer']"></ng-content></aside>
    }
  `,
})
export class AppHeader {
  static readonly stComponentName = "AppHeader";
  readonly componentName = "AppHeader";
  @NgInput() siteBar = false;
  @NgInput() navAlign?: "start" | "center";
  @NgInput() navLabel?: string;
  @NgInput() compact?: boolean;
  @NgInput() menuOpen = false;
  @NgInput() menuLabel = "Menu";
  @NgInput() drawerId = "st-appHeader-drawer-" + ++nextDrawerId;
  @Output() readonly menuToggle = new EventEmitter<void>();
  @NgInput() brandName?: string;
  @NgInput() productName?: string;
  @NgInput() logoSrc?: string;
  @NgInput() logoAlt?: string;
  @NgInput() brandHref?: string;
  @NgInput() brandLabel?: string;
  @NgInput("class") classInput?: string;

  get hostClass(): string {
    return classNames("st-appHeader", this.siteBar && "st-appHeader--siteBar", this.compact && "st-appHeader--compact", this.classInput);
  }
}
