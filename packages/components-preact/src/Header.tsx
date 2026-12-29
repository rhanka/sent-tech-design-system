import { useLayoutEffect, useRef } from "preact/hooks";
import { bindHeader, type HostMode } from "./header-host.js";
import type { HTMLAttributes } from "preact";
import { classNames } from "./classNames.js";
import type { ComponentChildren } from "./runtime.js";
import { useValue } from "./signals.js";
import type { MaybeSignal } from "./signals.js";

export type HeaderAccount = { name?: string; email?: string; avatarUrl?: string };

export function deriveInitials(name?: string): string {
  return (name ?? "")
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join("");
}

export type HeaderProps = HTMLAttributes<HTMLElement> & {
  brand?: ComponentChildren;
  title?: ComponentChildren;
  navigation?: Array<{ label: ComponentChildren; href: string }>;
  navItems?: Array<{ label: ComponentChildren; href: string }>;
  account?: HeaderAccount;
  actions?: ComponentChildren;
  hostMode?: HostMode;
  sticky?: MaybeSignal<boolean>;
};

export function Header({ brand, title, navigation, navItems, account, actions, children, hostMode = "auto", sticky: stickyInput = false, className, ...rest }: HeaderProps) {
  const sticky = useValue(stickyInput);
  const links = navigation ?? navItems ?? [];
  const element = useRef<HTMLElement>(null);
  const binding = useRef<ReturnType<typeof bindHeader>>(undefined);
  useLayoutEffect(() => {
    const controller = element.current ? bindHeader(element.current) : undefined;
    binding.current = controller;
    return () => {
      controller?.destroy();
      binding.current = undefined;
    };
  }, []);
  useLayoutEffect(() => {
    binding.current?.update(hostMode, links.length > 0 || actions != null || children != null || account != null);
  });
  return (
    <header
      {...rest}
      ref={element}
      className={classNames("st-header", sticky && "st-header--sticky", hostMode === "preserve" && "st-header--preserve", className)}
    >
      <div className="st-header__leading">
        {brand ? <a className="st-header__logo" href="/">{brand}</a> : null}
        {title ? <span className="st-header__title">{title}</span> : null}
      </div>
      <nav className="st-header__navigation">
        {links.map((link) => (
          <a key={link.href} href={link.href}>
            {link.label}
          </a>
        ))}
      </nav>
      {actions != null ? <div className="st-header__actions">{actions}</div> : null}
      {account ? (
        <div className="st-header__account">
          <span className="st-header__avatar st-header__avatar--initials">{deriveInitials(account.name)}</span>
          <span className="st-header__account-name">{account.name}</span>
          {account.email ? <span className="st-header__account-email">{account.email}</span> : null}
        </div>
      ) : null}
      {children != null ? <div className="st-header__content">{children}</div> : null}
    </header>
  );
}
