import { Component, ElementRef, EventEmitter, Input, Output, ViewChild } from "@angular/core";

import { Button } from "./Button.js";
import { Icon, type IconName } from "./Icon.js";
import { Modal } from "./Modal.js";
import { confirmDialogCopy } from "./confirm-dialog-copy.js";
import { createConfirmDialogState } from "./confirm-dialog-state.js";

export type ConfirmDialogProps = {
  open: boolean;
  title: string;
  icon?: IconName;
  tone?: "default" | "danger";
  busy?: boolean;
  error?: string;
  locale?: string;
};

@Component({
  selector: "st-confirm-dialog",
  standalone: true,
  imports: [Button, Icon, Modal],
  template: `
    <st-modal [open]="open" [title]="title.trim() || 'Modal'" class="st-confirm-dialog" [closeLabel]="copy.close"
      [closeOnOutsideClick]="true" [lockScroll]="true" [preventDismiss]="busy" [keepCloseFocusable]="true" (close)="cancel.emit()">
      <div #content class="st-confirm-dialog__content">
        @if (icon) {
          <div class="st-confirm-dialog__icon" aria-hidden="true"><st-icon [name]="icon" [size]="32"></st-icon></div>
        }
        <h2 class="st-confirm-dialog__title">{{ title }}</h2>
        <div class="st-confirm-dialog__message"><ng-content></ng-content></div>
        <div class="st-confirm-dialog__status" role="status">{{ busy ? copy.busy : "" }}</div>
        <div class="st-confirm-dialog__error" role="alert">{{ error }}</div>
        <div class="st-confirm-dialog__actions">
          <st-button [variant]="tone === 'danger' ? 'danger' : 'primary'" [aria-disabled]="busy || undefined"
            [attr.data-st-modal-initial-focus]="tone === 'danger' ? null : ''"
            (click)="requestConfirm()">{{ copy.confirm }}</st-button>
          <st-button variant="secondary" [aria-disabled]="busy || undefined"
            [attr.data-st-modal-initial-focus]="tone === 'danger' ? '' : null"
            (click)="requestCancel()">{{ copy.cancel }}</st-button>
        </div>
      </div>
    </st-modal>
  `,
})
export class ConfirmDialog implements ConfirmDialogProps {
  static readonly stComponentName = "ConfirmDialog";

  @Input({ required: true }) open = false;
  @Input({ required: true }) title = "";
  @Input() icon?: IconName;
  @Input() tone: "default" | "danger" = "default";
  @Input() busy = false;
  @Input() error?: string;
  @Input() locale?: string;

  @Output() readonly confirm = new EventEmitter<void>();
  @Output() readonly cancel = new EventEmitter<void>();

  @ViewChild("content") private content?: ElementRef<HTMLDivElement>;
  private readonly dialogState = createConfirmDialogState();

  ngAfterViewChecked(): void {
    this.dialogState.update(this.open, this.busy, this.error, this.content?.nativeElement);
  }

  requestConfirm(): void {
    if (!this.busy) this.dialogState.confirm(() => this.confirm.emit());
  }

  requestCancel(): void {
    if (!this.busy) this.cancel.emit();
  }

  get copy() {
    return confirmDialogCopy(this.locale);
  }
}
