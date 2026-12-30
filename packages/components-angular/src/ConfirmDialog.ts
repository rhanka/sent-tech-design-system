import { Component, EventEmitter, Input, Output } from "@angular/core";

import { Button } from "./Button.js";
import { Icon, type IconName } from "./Icon.js";
import { Modal } from "./Modal.js";
import { confirmDialogCopy } from "./confirm-dialog-copy.js";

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
    <st-modal [open]="open" [title]="title" class="st-confirm-dialog" [closeLabel]="copy.close"
      [closeOnOutsideClick]="true" [preventDismiss]="pending" (close)="cancel.emit()">
      <div class="st-confirm-dialog__content">
        @if (icon) {
          <div class="st-confirm-dialog__icon" aria-hidden="true"><st-icon [name]="icon" [size]="32"></st-icon></div>
        }
        <h2 class="st-confirm-dialog__title">{{ title }}</h2>
        <div class="st-confirm-dialog__message"><ng-content></ng-content></div>
        <div class="st-confirm-dialog__status" role="status">{{ pending ? copy.busy : "" }}</div>
        <div class="st-confirm-dialog__error" role="alert">{{ error }}</div>
        <div class="st-confirm-dialog__actions">
          <st-button [variant]="tone === 'danger' ? 'danger' : 'primary'" [disabled]="pending"
            [attr.data-st-modal-initial-focus]="tone === 'danger' ? null : ''"
            (click)="requestConfirm()">{{ copy.confirm }}</st-button>
          <st-button variant="secondary" [disabled]="pending"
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

  requestConfirm(): void {
    if (!this.pending) this.confirm.emit();
  }

  requestCancel(): void {
    if (!this.pending) this.cancel.emit();
  }

  get copy() {
    return confirmDialogCopy(this.locale);
  }

  get pending(): boolean {
    return this.busy && !this.error;
  }
}
