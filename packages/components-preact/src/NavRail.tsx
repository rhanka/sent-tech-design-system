import { IconButton } from "./IconButton.js";
import { useId, useRef, useImperativeHandle } from "preact/hooks";
import { forwardRef } from "./runtime.js";
import type { HTMLAttributes } from "preact";
import { classNames } from "./classNames.js";
import type { ComponentChildren, TargetedMouseEvent } from "./runtime.js";
import { useValue } from "./signals.js";
import type { MaybeSignal } from "./signals.js";

export interface NavRailItem {
  id: string;
  label: ComponentChildren;
  href?: string;
  active?: boolean;
  disabled?: boolean;
  badge?: ComponentChildren;
  icon?: ComponentChildren;
  indicator?: ComponentChildren;
  description?: string;
}

export type NavRailProps = HTMLAttributes<HTMLElement> & {
  items?: NavRailItem[];
  iconOnly?: boolean;
  label?: string;
  activeItemId?: MaybeSignal<string>;
  onItemSelect?: (id: string, event?: TargetedMouseEvent<HTMLElement>) => void;
  footer?: ComponentChildren;
};

export const NavRail = forwardRef<{ focusItem(id: string): void }, NavRailProps>(function NavRail({
  items = [], iconOnly = false, label = "Primary navigation", activeItemId: activeItemIdInput, onItemSelect, footer, className, children, ...rest
}, ref) {
  const uid = useId();
  const rail = useRef<HTMLElement>(null);
  useImperativeHandle(ref, () => ({
    focusItem(id: string) {
      const index = items.findIndex(item => item.id === id);
      rail.current?.querySelectorAll<HTMLElement>(".st-navRail__item")[index]?.focus();
    }
  }), [items]);
  const activeItemId = useValue(activeItemIdInput);
  return (
    <nav {...rest} ref={rail} className={classNames("st-navRail", iconOnly && "st-navRail--icons", className)} aria-label={label}>
      <div className="st-navRail__items">
        {items.map((item) => {
          const active = item.active === true || item.id === activeItemId;
          const label = typeof item.label === "string" ? item.label : item.id;
          const descriptionId = item.description ? `${uid}-state-${item.id}` : undefined;
          const attributes = { title: label, "aria-label": iconOnly ? label : undefined, "aria-describedby": descriptionId };
          const content = <>
            {item.icon ? <span className="st-navRail__icon">{item.icon}</span> : null}
            {!iconOnly && <span className="st-navRail__label">{item.label}</span>}
            {item.indicator != null && <span className="st-navRail__indicator" aria-hidden="true">{item.indicator}</span>}
            {descriptionId && <span hidden id={descriptionId}>{item.description}</span>}
            {item.badge != null && <span className="st-navRail__badge">{item.badge}</span>}
          </>;
          if (iconOnly) {
            const shortcut = item.href && !item.disabled ? { href: item.href } : { disabled: item.disabled };
            return (
              <IconButton key={item.id} {...attributes} {...shortcut} className="st-navRail__item"
                size="sm" variant="ghost" aria-current={active ? "page" : undefined}
                onClick={(event: TargetedMouseEvent<HTMLElement>) => { if (!item.disabled) onItemSelect?.(item.id, event); }}>
                {content}
              </IconButton>
            );
          }
          return item.href && !item.disabled ? (
            <a key={item.id} {...attributes} className={classNames("st-navRail__item", active && "st-navRail__item--active")} href={item.href} aria-current={active ? "page" : undefined} onClick={() => onItemSelect?.(item.id)}>{content}</a>
          ) : (
            <button key={item.id} {...attributes} className={classNames("st-navRail__item", active && "st-navRail__item--active")} type="button" disabled={item.disabled} aria-current={active ? "page" : undefined} onClick={() => !item.disabled && onItemSelect?.(item.id)}>{content}</button>
          );
        })}
        {children}
      </div>
      {footer ? <footer className="st-navRail__footer">{footer}</footer> : null}
    </nav>
  );
});
