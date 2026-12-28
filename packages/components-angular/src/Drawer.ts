import { listenDrawerEscape, trapDialogTab } from "./modal-layer.js";
import { Component, ElementRef, ViewChild, EventEmitter, Input as NgInput, Output } from "@angular/core";

import { classNames } from "./classNames.js";

export type DrawerSide = "left" | "right" | "bottom";

/** @deprecated Use {@link DrawerSide}. Kept for backward compatibility. */
export type DrawerPlacement = DrawerSide;

export type DrawerProps = {
  open?: boolean;
  title?: string;
  description?: string;
  side?: DrawerSide;
  closeLabel?: string;
  siteBar?: boolean;
  fullBleed?: boolean;
  class?: string;
};

@Component({
  selector: "st-drawer",
  standalone: true,
  template: `
    @if (open) {
      <div
        class="st-drawer__backdrop"
        data-testid="st-drawer-backdrop"
        role="presentation"
        (click)="onBackdropClick($event)"
      >
        <aside #panel tabindex="-1"
          [attr.data-st-component]="componentName"
          [class]="hostClass"
          role="dialog"
          aria-modal="true"
          [attr.aria-label]="title || 'Drawer'"
        >
          @if (!fullBleed) {
            <header class="st-drawer__header">
              <div>
                @if (title) {
                  <h2 class="st-drawer__title">{{ title }}</h2>
                }
                @if (description) {
                  <p class="st-drawer__description">{{ description }}</p>
                }
              </div>
              <button
                type="button"
                class="st-drawer__close"
                [attr.aria-label]="closeLabel || 'Close'"
                (click)="close.emit()"
              >
                @if (siteBar) {
                  <svg width="18" height="18" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true">
                    <path d="M18 6 6 18M6 6l12 12" />
                  </svg>
                } @else { <span aria-hidden="true">x</span> }
              </button>
            </header>
          }
          <div class="st-drawer__body">
            <ng-content></ng-content>
          </div>
          @if (footer != null) {
            <footer class="st-drawer__footer">
              <ng-content select="[slot='footer']"></ng-content>
            </footer>
          }
        </aside>
      </div>
    }
  `,
})
export class Drawer {
  static readonly stComponentName = "Drawer";
  readonly componentName = "Drawer";

  @NgInput() open?: boolean;
  @NgInput() title?: string;
  @NgInput() description?: string;
  @NgInput() side?: DrawerSide;
  @NgInput() closeLabel?: string;
  @NgInput() siteBar = false;
  @NgInput() fullBleed = false;
  @NgInput() footer?: unknown;
  @NgInput("class") classInput?: string;

  @Output() readonly close = new EventEmitter<void>();

  get hostClass(): string {
    return classNames(
      "st-drawer",
      `st-drawer--${this.side ?? "right"}`,
      this.fullBleed && "st-drawer--fullBleed",
      this.classInput,
    );
  }

  private dispose?: () => void;

  @ViewChild("panel") set panel(ref: ElementRef<HTMLElement> | undefined) {
    this.dispose?.();
    this.dispose = undefined;
    const panel = ref?.nativeElement;
    const doc = panel?.ownerDocument;
    if (!panel || !doc?.defaultView || !panel.focus) return;
    const opener = doc.activeElement;
    const stopEscape = listenDrawerEscape(panel, () => this.close.emit(), () => this.close.observed);
    const onTab = (event: KeyboardEvent) => {
      if (event.key === "Tab" && !event.defaultPrevented && !panel.closest("[inert]")) trapDialogTab(event, panel);
    };
    doc.addEventListener("keydown", onTab);
    (panel.querySelector<HTMLElement>(".st-drawer__close") ?? panel).focus();
    this.dispose = () => {
      stopEscape();
      doc.removeEventListener("keydown", onTab);
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus();
    };
  }

  ngOnDestroy(): void {
    this.dispose?.();
  }

  onBackdropClick(event: MouseEvent): void {
    if (event.target === event.currentTarget) {
      this.close.emit();
    }
  }
}
