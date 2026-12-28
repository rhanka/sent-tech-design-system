import { useImperativeHandle } from "preact/hooks";
import { forwardRef } from "./runtime.js";
import { ChevronDown } from "lucide-preact";
import { useContext, useEffect, useRef } from "preact/hooks";
import { classNames } from "./classNames.js";
import { PanelStackContext, PanelStackVersionContext } from "./PanelStack.js";
import type { ComponentChildren } from "./runtime.js";
import type { MaybeSignal } from "./signals.js";

export type PanelSectionProps = {
  id: string;
  label: string;
  compact?: boolean;
  basis?: string;
  children?: ComponentChildren;
  /** Optional header-trailing controls (buttons, counts…). */
  actions?: ComponentChildren;
  className?: MaybeSignal<string>;
};

/**
 * PanelSection — one collapsible region inside a {@link PanelStack}. A
 * section outside a PanelStack (no context) falls back to a fully expanded,
 * scroll-owning, non-primary section so it still renders sanely in
 * isolation — but the component is designed to always live inside a stack.
 *
 * Content is mounted ONCE and only ever hidden via CSS on collapse (see
 * `.st-panelSection__body--collapsed` in styles.css) — a chat session, a map
 * or any other stateful widget rendered here survives collapse/expand
 * without remounting.
 */
export const PanelSection = forwardRef<{ focus(): void }, PanelSectionProps>(function PanelSection(
  { id, label, children, actions, compact = false, basis, className }, ref
) {
  const stack = useContext(PanelStackContext);
  // Subscribe to the stack's version so this section re-renders (and
  // recomputes isPrimary/isExpanded/isScrollOwner) on every registration /
  // expansion / auto-collapse change. The value itself is unused — reading
  // the context is the subscription.
  useContext(PanelStackVersionContext);

  const rootRef = useRef<HTMLDivElement | null>(null);
  useImperativeHandle(ref, () => ({
    focus: () => headerRef.current?.querySelector("button")?.focus({ preventScroll: true })
  }), []);
  const headerRef = useRef<HTMLDivElement | null>(null);

  // Register with the parent stack (mount order) so it can fall back to
  // "the first section" whenever nothing else designates a scroll owner
  // (unset or stale `expanded`/`primary`) — see PanelStack.tsx's `register`.
  // Same register-in-an-effect / return-the-unregister-callback idiom as
  // SelectableRow.
  useEffect(() => {
    if (!stack || !rootRef.current || !headerRef.current) return;
    return stack.register(id, rootRef.current, headerRef.current);
  }, [stack, id]);

  const triggerId = `st-panelSection-trigger-${id}`;
  const regionId = `st-panelSection-region-${id}`;

  const isPrimary = stack?.isPrimary(id) ?? false;
  const banded = stack?.banded && !isPrimary;
  const expanded = stack?.isExpanded(id) ?? true;
  const scrollOwner = stack?.isScrollOwner(id) ?? true;

  function onTriggerClick() {
    stack?.toggle(id);
  }

  const rootClasses = classNames("st-panelSection", compact && "st-panelSection--compact", scrollOwner && "st-panelSection--scrollOwner", className);

  const bodyClasses = classNames(
    "st-panelSection__body",
    scrollOwner
      ? "st-panelSection__body--scrollOwner"
      : !expanded
        ? "st-panelSection__body--collapsed"
        : null,
  );

  return (
    <div className={rootClasses} style={expanded && basis ? { flex: `0 1 ${basis}` } : undefined} data-panel-section-id={id} ref={rootRef}>
      <div className={classNames("st-panelSection__header", banded && "st-panelSection__header--banded")} ref={headerRef}>
        <h3 className="st-panelSection__heading">
          {isPrimary ? (
            <span className="st-panelSection__title st-panelSection__title--primary" id={triggerId}>
              {label}
            </span>
          ) : (
            <button
              type="button"
              className="st-panelSection__trigger"
              aria-expanded={expanded ? "true" : "false"}
              aria-controls={regionId}
              id={triggerId}
              onClick={onTriggerClick}
            >
              {banded && <span className="st-panelSection__disclosure" aria-hidden="true" />}
              <span className="st-panelSection__title">{label}</span>
              {!banded && <span
                className={classNames("st-panelSection__icon", expanded && "st-panelSection__icon--expanded")}
                aria-hidden="true"
              >
                <ChevronDown size={18} strokeWidth={2.25} aria-hidden="true" />
              </span>}
            </button>
          )}
        </h3>
        {actions != null ? <div className="st-panelSection__actions">{actions}</div> : null}
      </div>
      {/* Mounted once, always — collapsing is purely a class/CSS concern
          (sizing + hiding this region), never a conditional block. */}
      <div className={bodyClasses} role="region" id={regionId} aria-labelledby={triggerId}>
        {children}
      </div>
    </div>
  );
});

PanelSection.displayName = "PanelSection";
