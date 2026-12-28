import { listenPopoverEscape } from "./modal-layer.js";
import { Component, ElementRef, ViewChild, ChangeDetectorRef, EventEmitter, Input as NgInput, Output } from "@angular/core";

import { injectMenuDependency } from "./menu-host.js";
import { classNames } from "./classNames.js";

export type PopoverPlacement = "top" | "right" | "bottom" | "left";

export type PopoverOpenOn = "manual" | "hover";

export type PopoverProps = {
  content?: string;
  label?: string;
  triggerLabel?: string;
  open?: boolean;
  placement?: PopoverPlacement;
  openOn?: PopoverOpenOn;
  class?: string;
};

@Component({
  selector: "st-popover",
  standalone: true,
  template: `
    <span #host
      [attr.data-st-component]="componentName"
      class="st-popover-host"
      (mouseenter)="onHover(true)"
      (mouseleave)="onHover(false)"
      (focusin)="onHover(true)"
      (focusout)="onHover(false)"
      (click)="onHostClick()"
    >
      <ng-content select="[slot='trigger']"></ng-content>
      @if (triggerLabel) {
        <button type="button" class="st-popover__trigger">{{ triggerLabel }}</button>
      }
      @if (isOpen) {
        <section #popup
          [class]="popoverClass"
          role="dialog"
          [attr.aria-label]="label || content || 'Popover'"
        >
          <ng-content></ng-content>
          {{ content }}
        </section>
      }
    </span>
  `,
})
export class Popover {
  static readonly stComponentName = "Popover";
  readonly componentName = "Popover";

  @NgInput() content?: string;
  @NgInput() label?: string;
  @NgInput() triggerLabel?: string;
  @NgInput() open?: boolean;
  @NgInput() placement?: PopoverPlacement;
  @NgInput() openOn?: PopoverOpenOn;
  @NgInput("class") classInput?: string;

  @Output() readonly close = new EventEmitter<void>();

  @Output() readonly openChange = new EventEmitter<boolean>();
  @ViewChild("host", { static: true }) private host?: ElementRef<HTMLElement>;
  private readonly detector = injectMenuDependency(ChangeDetectorRef);
  private stopEscape?: () => void;

  @ViewChild("popup") set popup(ref: ElementRef<HTMLElement> | undefined) {
    this.stopEscape?.();
    const host = this.host?.nativeElement;
    if (!ref || !host?.ownerDocument.defaultView) return;
    this.stopEscape = listenPopoverEscape(host, () => {
      this.localOpen = this.hovered = false;
      this.openChange.emit(false);
      this.close.emit();
      this.detector?.markForCheck();
    });
  }

  ngOnDestroy(): void {
    this.stopEscape?.();
  }

  localOpen = false;
  hovered = false;

  get isOpen(): boolean {
    if (this.open !== undefined) return this.open;
    if (this.openOn === "hover") return this.hovered;
    return this.localOpen;
  }

  get popoverClass(): string {
    return classNames("st-popover", `st-popover--${this.placement ?? "bottom"}`);
  }

  onHover(value: boolean): void {
    this.hovered = value;
    if (this.openOn === "hover") this.openChange.emit(value);
  }

  onHostClick(): void {
    if (this.openOn !== "hover") {
      const next = !this.isOpen;
      if (this.open === undefined) this.localOpen = next;
      this.openChange.emit(next);
    }
  }
}
