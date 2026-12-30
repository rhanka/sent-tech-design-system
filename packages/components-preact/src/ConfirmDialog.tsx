import { useLayoutEffect, useRef } from "preact/hooks";
import type { ComponentChildren } from "./runtime.js";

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
  children: ComponentChildren;
  onConfirm: () => void;
  onCancel: () => void;
};

export function ConfirmDialog({
  open, title, icon, children, tone = "default", busy = false, error, locale, onConfirm, onCancel,
}: ConfirmDialogProps) {
  const copy = confirmDialogCopy(locale);
  const state = useRef<ReturnType<typeof createConfirmDialogState> | null>(null);
  state.current ??= createConfirmDialogState();
  const dialogState = state.current;
  const content = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    dialogState.update(open, busy, content.current);
  }, [dialogState, open, busy]);
  const danger = tone === "danger";

  return (
    <Modal open={open} title={title.trim() || "Modal"} className="st-confirm-dialog" closeLabel={copy.close}
      closeOnOutsideClick lockScroll preventDismiss={busy} keepCloseFocusable onClose={onCancel}>
      <div ref={content} className="st-confirm-dialog__content">
        {icon && <div className="st-confirm-dialog__icon" aria-hidden="true"><Icon name={icon} size={32} /></div>}
        <div className="st-confirm-dialog__title" aria-hidden="true">{title}</div>
        <div className="st-confirm-dialog__message">{children}</div>
        <div className="st-confirm-dialog__status" role="status">{busy ? copy.busy : ""}</div>
        <div className="st-confirm-dialog__error" role="alert">{error}</div>
        <div className="st-confirm-dialog__actions">
          <Button variant={danger ? "danger" : "primary"} aria-disabled={busy || undefined} onClick={event => { if (!busy) dialogState.confirm(event.detail, onConfirm); }}
            onKeyDown={event => { if (event.repeat && (event.key === "Enter" || event.key === " ")) event.preventDefault(); }}
            data-st-modal-initial-focus={!danger ? "" : undefined}>{copy.confirm}</Button>
          <Button variant="secondary" aria-disabled={busy || undefined} onClick={() => { if (!busy) onCancel(); }}
            data-st-modal-initial-focus={danger ? "" : undefined}>{copy.cancel}</Button>
        </div>
      </div>
    </Modal>
  );
}
