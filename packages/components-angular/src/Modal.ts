import { enterModal } from "./modal-layer.js";
import { Component, ElementRef, ViewChild, EventEmitter, Input as NgInput, Output } from "@angular/core";

import { classNames } from "./classNames.js";

export type ModalSize = "sm" | "md" | "lg" | "xl";

export type ModalProps = {
  open?: boolean;
  title?: string;
  description?: string;
  /** Set the alignment of the dialog text and footer actions. */
  alignment?: "start" | "center";
  size?: ModalSize;
  class?: string;
  closeLabel?: string;
  closeOnOutsideClick?: boolean;
  preventDismiss?: boolean;
  keepCloseFocusable?: boolean;
  lockScroll?: boolean;
  dismissible?: boolean;
  zIndex?: number;
};

@Component({
  selector: "st-modal",
  standalone: true,
  template: `
    @if (open) {
      <div
        class="st-modal__backdrop"
        role="presentation"
        [style.z-index]="zIndex != null ? zIndex : null"
        (click)="onBackdropClick($event)"
      >
        <section #panel
          [attr.data-st-component]="componentName"
          [class]="hostClass"
          role="dialog"
          aria-modal="true"
          [attr.aria-label]="title || 'Modal'"
          tabindex="-1"
        >
          <header class="st-modal__header">
            <div>
              @if (title) {
                <h2 class="st-modal__title">{{ title }}</h2>
              }
              @if (description) {
                <p class="st-modal__description">{{ description }}</p>
              }
            </div>
            @if (!preventDismiss || keepCloseFocusable) {
              <button type="button" class="st-modal__close" [attr.aria-label]="closeLabel || 'Close'"
                [attr.aria-disabled]="preventDismiss || null" (click)="requestClose()">
                <svg width="18" height="18" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2.25" stroke-linecap="round" aria-hidden="true">
                  <path d="M18 6 6 18M6 6l12 12" />
                </svg>
              </button>
            }
          </header>
          <div class="st-modal__body">
            <ng-content></ng-content>
          </div>
          <footer class="st-modal__footer">
            <ng-content select="[slot='footer']"></ng-content>
          </footer>
        </section>
      </div>
    }
  `,
})
export class Modal {
  static readonly stComponentName = "Modal";
  readonly componentName = "Modal";

  @NgInput() open?: boolean;
  @NgInput() title?: string;
  @NgInput() description?: string;
  @NgInput() alignment?: ModalProps["alignment"];
  @NgInput() size?: ModalSize;
  @NgInput() closeLabel?: string;
  @NgInput() closeOnOutsideClick = false;
  @NgInput() preventDismiss = false;
  @NgInput() keepCloseFocusable = false;
  @NgInput() lockScroll = true;
  @NgInput() dismissible = true;
  @NgInput() zIndex?: number;
  @NgInput("class") classInput?: string;

  @Output() readonly close = new EventEmitter<void>();

  get hostClass(): string {
    return classNames(
      "st-modal",
      this.alignment && `st-modal--${this.alignment}`,
      this.size && `st-modal--${this.size}`,
      this.classInput,
    );
  }

  private layer?: ReturnType<typeof enterModal>;

  @ViewChild("panel") set panel(ref: ElementRef<HTMLElement> | undefined) {
    this.layer?.destroy();
    this.layer = undefined;
    if (ref?.nativeElement.ownerDocument.defaultView?.MutationObserver) {
      this.layer = enterModal(ref.nativeElement, () => this.dismiss(), this.lockScroll);
    }
  }

  ngOnChanges(): void {
    this.layer?.setLockScroll(this.lockScroll);
  }

  ngOnDestroy(): void {
    this.layer?.destroy();
  }

  requestClose(): void {
    if (this.preventDismiss) return;
    if (this.layer) this.layer.close(() => this.close.emit());
    else this.close.emit();
  }

  private dismiss(): boolean {
    if (this.dismissible === false || this.preventDismiss || !this.close.observed) return false;
    this.requestClose();
    return true;
  }

  onBackdropClick(event: MouseEvent): void {
    if (this.closeOnOutsideClick && event.target === event.currentTarget) this.dismiss();
  }
}
