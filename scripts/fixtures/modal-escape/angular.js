import "@angular/compiler";
import { Component, createComponent, provideZonelessChangeDetection } from "@angular/core";
import { createApplication } from "@angular/platform-browser";
import { AppHeader, Drawer, IconButton, IdentityMenu, MenuPopover, Modal, OverflowMenu, Popover } from "../../../packages/components-angular/dist/index.js";

export function controls(target) {
  return mount(target, Component({
    standalone: true,
    imports: [AppHeader, Drawer, IconButton, IdentityMenu],
    template: `
      <st-app-header [compact]="true" [menuOpen]="menu" (menuToggle)="menu = !menu">
        <span slot="nav">Desktop nav</span>
        <span slot="actions">Desktop actions</span>
        <span slot="drawer">Pages</span>
      </st-app-header>
      <st-identity-menu [user]="user" [isAuthenticated]="true" variant="accordion"></st-identity-menu>
      <st-identity-menu [user]="user" [isAuthenticated]="true" variant="accordion" [siteBar]="true"></st-identity-menu>
      <st-icon-button href="#file" aria-label="Save" id="save" target="_blank" rel="noreferrer" download="file.txt">Y</st-icon-button>
      <button id="open" (click)="open = true">Tools</button>
      <st-drawer [open]="open" title="Tools"></st-drawer>`,
  })(class {
    user = { displayName: "Sam" };
    menu = false;
    open = false;
  }));
}

export async function show(target, drawer) {
  const panel = drawer ? "st-drawer" : "st-modal";
  const Consumer = Component({
    standalone: true,
    imports: [Drawer, IconButton, MenuPopover, Modal, OverflowMenu, Popover],
    template: `
      <${panel} [open]="open" title="Review" (close)="open = false">
        <st-icon-button aria-label="Disabled" href="#wrong" [disabled]="true">X</st-icon-button>
        <st-icon-button aria-label="Enabled" href="#right" [disabled]="false">Y</st-icon-button>
        <st-overflow-menu [items]="items"></st-overflow-menu>
        <button #trigger id="options" (click)="menu = true">Options</button>
        <st-menu-popover [(open)]="menu" [trigger]="trigger" label="Options"><button>Option</button></st-menu-popover>
        <st-popover label="Details" [(open)]="details">
          <button slot="trigger" id="details">Details</button>
          <button>Action</button>
        </st-popover>
      </${panel}>`,
  })(class {
    open = true;
    menu = false;
    details = false;
    items = [{ value: "edit", label: "Edit" }];
  });
  return mount(target, Consumer);
}

async function mount(target, Consumer) {
  const app = await createApplication({ providers: [provideZonelessChangeDetection()] });
  const ref = createComponent(Consumer, { environmentInjector: app.injector, hostElement: target });
  app.attachView(ref.hostView);
  app.tick();
}
