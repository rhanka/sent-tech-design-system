import type { ComponentChildren } from "./runtime.js";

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
  children: ComponentChildren;
  onConfirm: () => void;
  onCancel: () => void;
};

export function ConfirmDialog({
  open, title, icon, children, tone = "default", busy = false, error, locale, onConfirm, onCancel,
}: ConfirmDialogProps) {
  const copy = confirmDialogCopy(locale);
  const pending = busy && !error;
  const danger = tone === "danger";

  return (
    <Modal open={open} title={title} className="st-confirm-dialog" closeLabel={copy.close}
      closeOnOutsideClick preventDismiss={pending} onClose={onCancel}>
      <div className="st-confirm-dialog__content">
        {icon && <div className="st-confirm-dialog__icon" aria-hidden="true"><Icon name={icon} size={32} /></div>}
        <h2 className="st-confirm-dialog__title">{title}</h2>
        <div className="st-confirm-dialog__message">{children}</div>
        <div className="st-confirm-dialog__status" role="status">{pending ? copy.busy : ""}</div>
        <div className="st-confirm-dialog__error" role="alert">{error}</div>
        <div className="st-confirm-dialog__actions">
          <Button variant={danger ? "danger" : "primary"} disabled={pending} onClick={onConfirm}
            data-st-modal-initial-focus={!danger ? "" : undefined}>{copy.confirm}</Button>
          <Button variant="secondary" disabled={pending} onClick={onCancel}
            data-st-modal-initial-focus={danger ? "" : undefined}>{copy.cancel}</Button>
        </div>
      </div>
    </Modal>
  );
}
