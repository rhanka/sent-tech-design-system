import { enterModal } from "./modal-layer.js";
import { X } from "lucide-preact";
import type { HTMLAttributes } from "preact";
import { useEffect, useLayoutEffect, useRef } from "preact/hooks";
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
  closeOnOutsideClick?: boolean;
  preventDismiss?: boolean;
  lockScroll?: boolean;
  zIndex?: number;
};

const useModalEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

export function Modal({
  open: openInput = false,
  title,
  description,
  footer,
  onClose,
  dismissible = true, closeOnOutsideClick = false, preventDismiss = false, lockScroll = true, zIndex, closeLabel = "Close",
  children,
  className,
  ...rest
}: ModalProps) {
  const open = useValue(openInput);
  const dialogRef = useRef<HTMLElement>(null);
  const layer = useRef<ReturnType<typeof enterModal> | null>(null);
  const dismiss = useRef<() => void>(() => {});
  function requestClose() {
    if (!preventDismiss && onClose) layer.current?.close(onClose);
  }
  dismiss.current = () => { if (dismissible) requestClose(); };
  useModalEffect(() => {
    if (!open || !dialogRef.current) return;
    const current = enterModal(dialogRef.current, () => dismiss.current(), lockScroll);
    layer.current = current;
    return () => {
      layer.current = null;
      current.destroy();
    };
  }, [open]);
  useModalEffect(() => { layer.current?.setLockScroll(lockScroll); }, [lockScroll]);
  if (!open) return null;
  return (
    <div className="st-modal__backdrop" style={{ zIndex }} onClick={event => {
      if (closeOnOutsideClick && event.target === event.currentTarget) dismiss.current();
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
          {!preventDismiss && <button type="button" className="st-modal__close" onClick={requestClose} aria-label={closeLabel}>
            <X size={18} strokeWidth={2.25} aria-hidden="true" />
          </button>}
        </div>
        {description ? <p className="st-modal__description">{description}</p> : null}
        <div className="st-modal__body">{children}</div>
        {footer ? <div className="st-modal__footer">{footer}</div> : null}
      </section>
    </div>
  );
}
