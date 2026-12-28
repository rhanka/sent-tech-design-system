// @vitest-environment jsdom
import "@angular/compiler";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Component, createComponent, provideZonelessChangeDetection } from "@angular/core";
import type { Type } from "@angular/core";
import { createApplication } from "@angular/platform-browser";

import {
  AppChrome, AppHeader, AppShell, CodeSnippet, Drawer, IconButton, IdentityMenu, MenuPopover,
  Modal, NavRail, NavShell, OverflowMenu, PanelSection, PanelStack, Popover, Textarea,
} from "../dist/index.js";

const cleanup: Array<() => void> = [];
afterEach(() => {
  for (const destroy of cleanup.splice(0)) destroy();
});

async function mount(template: string, imports: Type<unknown>[]) {
  const Consumer = Component({ standalone: true, imports, template })(class Consumer {
    open = false;
    second = false;
    locked = false;
    mandatory = false;
    popup = false;
    changed = vi.fn();
    action = vi.fn();
    select = vi.fn();
    mode = vi.fn();
    ids = ["a", "b"];
    items = [{ label: "First", value: "1", selected: true }];
    services = [
      { label: "Comments", icon: "#", count: 3, mobileBar: true, description: "Unread", indicator: "!", opensDialog: true },
      { label: "More", icon: "+", items: [{ label: "Share", icon: ">", onClick: this.action }] },
    ];
  });
  const app = await createApplication({ providers: [provideZonelessChangeDetection()] });
  const root = document.createElement("div");
  document.body.append(root);
  const ref = createComponent(Consumer, { environmentInjector: app.injector, hostElement: root });
  app.attachView(ref.hostView);
  cleanup.push(() => {
    app.destroy();
    root.remove();
  });
  const tick = () => ref.changeDetectorRef.detectChanges();
  tick();
  const get = (selector: string) => {
    const node = root.querySelector<HTMLElement>(selector);
    if (!node) throw new Error("Missing " + selector + " in " + root.innerHTML);
    return node;
  };
  const click = (selector: string) => { get(selector).click(); tick(); };
  const key = (key: string, shiftKey = false) => {
    const event = new KeyboardEvent("keydown", { key, shiftKey, bubbles: true, cancelable: true });
    document.activeElement!.dispatchEvent(event);
    tick();
    return event.defaultPrevented;
  };
  return { root, get, tick, click, key, host: ref.instance };
}

describe("site bar and compact panels", () => {
  it("routes desktop and phone actions, restores focus, names controls and projects the account", async () => {
    const { get, host, tick, key, click } = await mount(`
      <ng-template #account>
        <st-identity-menu variant="accordion" [defaultOpen]="true" accountLabel="Account"
          [isAuthenticated]="true" [user]="{ displayName: 'Sam Fox' }"
          [actions]="[{ label: 'Stop', onClick: action }]"></st-identity-menu>
      </ng-template>
      <st-app-chrome [mobileMenuOpen]="open" [onMobileMenuToggle]="changed" [services]="services"
        [mobileIdentity]="account" [nav]="[{ label: 'Minutes', href: '/minutes', titleOnly: true }]"
        navLabel="Pages" closeLabel="Dismiss" modeLabel="Mode" colorMode="auto" locale="en" [onColorModeChange]="mode">
      </st-app-chrome>`, [AppChrome, IdentityMenu]);
    expect(get(".st-appHeader__nav--center").getAttribute("aria-label")).toBe("Pages");
    expect(get(".st-appChrome__documentTitle").textContent).toBe("Minutes");
    const phone = get(".st-appChrome__phoneActions button");
    expect(phone.getAttribute("aria-label")).toBe("Comments (3)");
    expect(phone.getAttribute("aria-haspopup")).toBe("dialog");
    expect(document.getElementById(phone.getAttribute("aria-describedby")!)?.textContent).toBe("Unread");
    click('[title="More"]');
    get(".st-appChrome__menuItem").focus();
    key("Escape");
    expect(document.activeElement).toBe(get('[title="More"]'));
    host.open = true;
    tick();
    expect(document.activeElement).toBe(get('[aria-label="Dismiss"]'));
    const drawer = get(".st-drawer");
    expect(drawer.textContent).not.toContain("Comments");
    expect(drawer.querySelectorAll("a")).toHaveLength(1);
    expect(get('.st-drawer [aria-label="Mode"] [aria-current="true"]').textContent).toContain("Auto mode");
    click('.st-drawer [aria-label="Mode"] button');
    expect(host.mode).toHaveBeenCalledWith("light");
    click(".st-drawer button.st-appChrome__drawerLink");
    expect(host.changed).toHaveBeenCalledOnce();
    expect(get(".st-drawer__footer .st-identityMenu__trigger").getAttribute("aria-label")).toBe("Account · Sam Fox");
    click(".st-identityMenu__item");
    expect(host.action).toHaveBeenCalledTimes(2);
  });

  it("connects a compact site header to its projected drawer", async () => {
    const { get, click, root } = await mount(`
      <st-app-header [siteBar]="true" [compact]="true" [menuOpen]="open" (menuToggle)="open = !open">
        <span slot="drawer">Pages</span>
      </st-app-header>`, [AppHeader]);
    click(".st-appHeader__burgerButton");
    expect(get(".st-appHeader__drawer").id).toBe(get('[aria-label="Menu"]').getAttribute("aria-controls"));
    expect(get(".st-appHeader__drawer").textContent).toBe("Pages");
    click(".st-appHeader__scrim");
    expect(root.querySelector(".st-appHeader__drawer")).toBeNull();
  });

  it("switches between the original slots and the compact drawer without site inputs", async () => {
    const { get, tick, click, host, root } = await mount(`
      <st-app-header [compact]="second" [menuOpen]="open" (menuToggle)="open = !open">
        <span slot="logo">Brand</span><span slot="nav">Links</span>
        <span slot="actions">Help</span><span slot="drawer">Pages</span>
      </st-app-header>`, [AppHeader]);
    expect(get("header").textContent).toBe("BrandLinksHelp");
    host.second = true;
    tick();
    expect(get("header").textContent?.trim()).toBe("Brand");
    click(".st-appHeader__burgerButton");
    expect(get(".st-appHeader__drawer").textContent).toBe("Pages");
    host.second = false;
    tick();
    expect(root.querySelector(".st-appHeader__drawer")).toBeNull();
    expect(get("header").textContent).toBe("BrandLinksHelp");
  });

  it("keeps dropdown keyboard and outside handling for a standalone accordion", async () => {
    const { get, key, root, tick } = await mount(`
      <st-identity-menu variant="accordion" [isAuthenticated]="true"
        [user]="{displayName:'Sam'}"></st-identity-menu>`, [IdentityMenu]);
    const trigger = get(".st-identityMenu__trigger");
    trigger.focus();
    key("ArrowDown");
    expect(document.activeElement).toBe(get('[role="menuitem"]'));
    expect(key("Escape")).toBe(true);
    expect(document.activeElement).toBe(trigger);
    key("ArrowDown");
    document.body.dispatchEvent(new Event("pointerdown", { bubbles: true }));
    tick();
    expect(root.querySelector('[role="menu"]')).toBeNull();
  });

  it("uses controlled state and navigates the compact identity menu from the keyboard", async () => {
    const { get, key, host, root } = await mount(`
      <st-app-header [siteBar]="true" navAlign="center"><span slot="nav">Docs</span></st-app-header>
      <st-identity-menu [siteBar]="true" [compact]="true" size="touch" [isAuthenticated]="true"
        [user]="{displayName:'Sam Fox'}" [(open)]="open" [defaultOpen]="true" settingsHref="/settings">
      </st-identity-menu>`, [AppHeader, IdentityMenu]);
    expect(get("nav").getAttribute("aria-label")).toBe("Primary");
    expect(root.querySelector('[role="menu"]')).toBeNull();
    const trigger = get(".st-identityMenu--touch .st-identityMenu__trigger");
    expect(trigger.textContent?.trim()).toBe("SF");
    trigger.focus();
    key("ArrowUp");
    expect(host.open).toBe(true);
    expect(document.activeElement?.textContent).toContain("Se déconnecter");
    key("Home");
    expect(document.activeElement).toBe(get("a"));
    key("Tab", true);
    expect(document.activeElement?.textContent).toContain("Se déconnecter");
    key("Escape");
    expect(document.activeElement).toBe(trigger);
  });

  it("keeps independent bodies mounted and folds every disclosure without affecting actions", async () => {
    const { root, get, host, click } = await mount(`
      <st-panel-stack [banded]="true" shape="independent" [defaultOpenSections]="ids" (openSectionsChange)="changed($event)">
        <st-panel-section id="a" label="First" [compact]="true" [actions]="true">
          <button slot="actions">Add</button><input />
        </st-panel-section>
        <st-panel-section id="b" label="Second" basis="30%"></st-panel-section>
      </st-panel-stack>`, [PanelStack, PanelSection]);
    const field = get("input");
    expect(root.querySelectorAll(".st-panelSection__header--banded .st-panelSection__disclosure")).toHaveLength(2);
    expect(get("#b").style.flexBasis).toBe("30%");
    click(".st-panelSection__actions button");
    expect(host.changed).not.toHaveBeenCalled();
    click("#b .st-panelSection__trigger");
    expect(host.changed).toHaveBeenLastCalledWith(["a"]);
    click(".st-panelSection--compact .st-panelSection__trigger");
    expect(host.changed).toHaveBeenLastCalledWith([]);
    expect(root.querySelectorAll(".st-panelSection--scrollOwner")).toHaveLength(0);
    expect(get("input")).toBe(field);
  });

  it("preserves controlled expansion and focuses the section trigger", async () => {
    const { get, click, host, tick } = await mount(`
      <st-panel-stack shape="independent" [openSections]="ids" (openSectionsChange)="changed($event)">
        <st-panel-section #section id="a" label="A"></st-panel-section>
        <st-panel-section id="b" label="B"></st-panel-section>
      </st-panel-stack>
      <button id="restore" (click)="section.focus()">Restore</button>`, [PanelStack, PanelSection]);
    click("#a button");
    expect(host.changed).toHaveBeenCalledWith(["b"]);
    expect(get("#a button").getAttribute("aria-expanded")).toBe("true");
    host.ids = ["b"];
    tick();
    expect(get("#a button").getAttribute("aria-expanded")).toBe("false");
    click("#restore");
    expect(document.activeElement).toBe(get("#a button"));
  });

  it("exposes the icon rail, activation event, splitter and compact editors", async () => {
    const { root, get, host, click, key } = await mount(`
      <ng-template #icon><svg aria-hidden="true"></svg></ng-template>
      <st-app-shell [primaryRail]="true" primaryRailLabel="Tools" [navigationPanel]="true"
        panelCollapse="none" [panelResize]="true" navigationResizeLabel="Width" [panelResizeStep]="8">
        <st-nav-rail slot="primaryRail" [footer]="tools" #rail [iconOnly]="true" [onItemSelect]="select"
          [items]="[{id:'a', label:'Inbox', icon:'I', href:'/'}, {id:'b', label:'Tasks', icon:icon, indicator:'!', description:'Waiting', active:true}]">
        </st-nav-rail>
      </st-app-shell>
      <button id="focus" (click)="rail.focusItem('b')">Focus</button>
      <st-icon-button href="/" [disabled]="true">Disabled</st-icon-button>
      <ng-template #tools>Tools</ng-template>
      <st-nav-shell [flush]="true" [footer]="tools">
        <st-textarea [bare]="true"></st-textarea>
        <st-code-snippet code="sample" [compact]="true"></st-code-snippet>
      </st-nav-shell>`, [AppShell, NavRail, IconButton, NavShell, Textarea, CodeSnippet]);
    const handle = get('[aria-label="Width"]');
    expect(handle.getAttribute("role")).toBe("separator");
    const width = Number(handle.getAttribute("aria-valuenow"));
    handle.focus();
    key("ArrowRight");
    expect(handle.getAttribute("aria-valuenow")).toBe(String(width + 8));
    expect(get('[aria-label="Tools"] a.st-iconButton--sm').getAttribute("aria-label")).toBe("Inbox");
    expect(root.querySelector(".st-navRail__label")).toBeNull();
    const tasks = get('button.st-iconButton--ghost[aria-current="page"]');
    expect(tasks.querySelector(".st-navRail__icon svg")).toBeTruthy();
    expect(root.querySelectorAll(".st-navRail__item")).toHaveLength(2);
    expect(document.getElementById(tasks.getAttribute("aria-describedby")!)?.textContent).toBe("Waiting");
    click("#focus");
    expect(document.activeElement).toBe(tasks);
    tasks.click();
    expect(host.select).toHaveBeenCalledWith("b", expect.objectContaining({ detail: 0 }));
    expect(get("button:disabled").hasAttribute("href")).toBe(false);
    get(".st-navShell--flush .st-textarea--bare");
    expect(get(".st-navShell--flush > .st-navShell__footer").textContent).toBe("Tools");
    expect(get(".st-navRail--icons > .st-navRail__footer").textContent).toBe("Tools");
    get(".st-codeSnippet.compact");
  });
});

describe("dialog layers", () => {
  it("locks scroll by default and ignores backdrop clicks until explicit dismissal", async () => {
    const { host, tick, click } = await mount(`
      <st-modal [open]="open" (close)="open = false"></st-modal>`, [Modal]);
    const overflow = document.body.style.overflow;
    host.open = true;
    tick();
    expect(document.body.style.overflow).toBe("hidden");
    click(".st-modal__backdrop");
    expect(host.open).toBe(true);
    expect(document.body.style.overflow).toBe("hidden");
    click(".st-modal__close");
    expect(host.open).toBe(false);
    expect(document.body.style.overflow).toBe(overflow);
  });

  it("checks the current drawer subscriptions before consuming Escape", async () => {
    const { key } = await mount(`
      <st-drawer [open]="true" title="Tools"></st-drawer>`, [Drawer]);
    expect(key("Escape")).toBe(false);
    const direct = new KeyboardEvent("keydown", { key: "Escape", cancelable: true });
    expect(document.dispatchEvent(direct)).toBe(true);
  });

  for (const panel of ["modal", "drawer"]) {
    for (const popup of ["overflow", "popover", "menu"]) {
      it(`closes the ${popup} before the ${panel} and restores both triggers`, async () => {
        const content = popup === "overflow"
          ? '<st-overflow-menu [items]="items"></st-overflow-menu>'
          : popup === "popover"
          ? '<st-popover [(open)]="popup" triggerLabel="Options"><button>First</button></st-popover>'
          : '<button #trigger (click)="popup = true">Options</button><st-menu-popover [(open)]="popup" [trigger]="trigger" label="Options" [items]="items"></st-menu-popover>';
        const { get, host, key, tick } = await mount(`
          <button id="launch">Launch</button>
          <st-${panel} [open]="open" (close)="open = false">${content}</st-${panel}>`,
          [panel === "modal" ? Modal : Drawer, OverflowMenu, Popover, MenuPopover]);
        const opener = get("#launch");
        opener.focus();
        host.open = true;
        tick();
        const button = get(`.st-${panel}__body button`);
        button.click();
        tick();
        get(popup === "popover" ? ".st-popover button" : '[role="menuitem"]').focus();
        expect(key("Escape")).toBe(true);
        expect(host.open).toBe(true);
        expect(document.activeElement).toBe(button);
        expect(key("Escape")).toBe(true);
        expect(host.open).toBe(false);
        expect(document.activeElement).toBe(opener);
      });
    }
  }

  it("keeps full-bleed drawers named and wraps Tab between their own controls", async () => {
    const { get, tick, host, key, root } = await mount(`
      <button id="opener">Open</button>
      <st-drawer [open]="open" [fullBleed]="true" title="Tools" (close)="open = false">
        <button id="first">First</button><button id="last">Last</button>
      </st-drawer>`, [Drawer]);
    get("#opener").focus();
    host.open = true;
    tick();
    expect(root.querySelector(".st-drawer__header")).toBeNull();
    expect(document.activeElement).toBe(get('.st-drawer--fullBleed[aria-label="Tools"]'));
    key("Tab");
    expect(document.activeElement).toBe(get("#first"));
    key("Tab", true);
    expect(document.activeElement).toBe(get("#last"));
    key("Escape");
    expect(document.activeElement).toBe(get("#opener"));
  });

  it("supports legacy dismissal, switches lock live, isolates lower dialogs and respects mandatory steps", async () => {
    const { get, host, root, key, tick, click } = await mount(`
      <button id="outside">Outside</button><div role="status"></div>
      <st-modal [open]="open" [lockScroll]="locked" [closeOnOutsideClick]="true" [preventDismiss]="mandatory" (close)="open = false">
        <span role="alert">Message</span>
      </st-modal>
      <st-modal [open]="second" [closeOnOutsideClick]="false" (close)="second = false"></st-modal>`, [Modal]);
    host.open = true;
    tick();
    expect(get("#outside").hasAttribute("inert")).toBe(true);
    expect(get('[role="status"]').hasAttribute("inert")).toBe(false);
    expect(document.body.style.overflow).toBe("");
    host.locked = host.second = true;
    tick();
    expect(document.body.style.overflow).toBe("hidden");
    expect(get('[role="alert"]').closest("[inert]")).toBeTruthy();
    click("st-modal:last-child .st-modal__backdrop");
    expect(host.second).toBe(true);
    key("Escape");
    expect(host.second).toBe(false);
    host.mandatory = true;
    tick();
    expect(key("Escape")).toBe(false);
    expect(root.querySelector(".st-modal__close")).toBeNull();
    host.mandatory = false;
    tick();
    click(".st-modal__backdrop");
    expect(host.open).toBe(false);
    expect(document.body.style.overflow).toBe("");
  });
});
