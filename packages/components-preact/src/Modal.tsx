import { enterModal } from "./modal-layer.js";
import { X } from "lucide-preact";
import type { HTMLAttributes } from "preact";
import { useLayoutEffect, useRef } from "preact/hooks";
import { classNames } from "./classNames.js";
import { text } from "./internal.js";
import type { ComponentChildren } from "./runtime.js";
import { useValue } from "./signals.js";
import type { MaybeSignal } from "./signals.js";

export type ModalProps = HTMLAttributes<HTMLElement> & {
  /** Plain value, or a signal in the Preact build (read at the edge). */
  open?: MaybeSignal<boolean>;
  title?: ComponentChildren;
  description?: ComponentChildren;
  footer?: ComponentChildren;
  onClose?: () => void;
  closeLabel?: string;
  dismissible?: boolean;
  zIndex?: number;
};

export function Modal({
  open: openInput = false,
  title,
  description,
  footer,
  onClose,
  dismissible = true, zIndex, closeLabel = "Close",
  children,
  className,
  ...rest
}: ModalProps) {
  const open = useValue(openInput);
  const dialogRef = useRef<HTMLElement>(null);
  const dismiss = useRef<() => void>(() => {});
  dismiss.current = () => { if (dismissible) onClose?.(); };
  useLayoutEffect(() => {
    if (open && dialogRef.current) return enterModal(dialogRef.current, () => dismiss.current());
  }, [open]);
  if (!open) return null;
  return (
    <div className="st-modal__backdrop" style={{ zIndex }} onClick={event => {
      if (event.target === event.currentTarget) dismiss.current();
    }}>
      <section
        {...rest}
        ref={dialogRef}
        className={classNames("st-modal", className)}
        role="dialog"
        aria-modal="true"
        aria-label={text(title) || "Modal"}
        tabIndex={-1}
      >
        <div className="st-modal__header">
          {title ? <h2 className="st-modal__title">{title}</h2> : null}
          <button type="button" className="st-modal__close" onClick={onClose} aria-label={closeLabel}>
            <X size={18} strokeWidth={2.25} aria-hidden="true" />
          </button>
        </div>
        {description ? <p className="st-modal__description">{description}</p> : null}
        <div className="st-modal__body">{children}</div>
        {footer ? <div className="st-modal__footer">{footer}</div> : null}
      </section>
    </div>
  );
}
