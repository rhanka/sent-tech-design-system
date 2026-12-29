// @vitest-environment jsdom
import "@angular/compiler";
import { Component, createComponent, provideZonelessChangeDetection, type ApplicationRef } from "@angular/core";
import { createApplication } from "@angular/platform-browser";
import { afterEach, expect, it, vi } from "vitest";
import { Header } from "../dist/Header.js";
import { HOST_NS, type HostView } from "./host-bridge.js";

const slot = Symbol.for(HOST_NS);
const trigger = () => document.querySelector<HTMLButtonElement>(".st-header__page-button");
let app: ApplicationRef | undefined;

const Consumer = Component({
  standalone: true,
  imports: [Header],
  template: `
    <st-header id="guide" title="Guide" [navigation]="[]" [hostMode]="hostMode">
      @if (actions) { <input slot="actions" aria-label="Search guide"> }
      {{ children ? "Guide contents" : "" }}
    </st-header>
  `,
})(class Consumer {
  hostMode: "auto" | "preserve" = "auto";
  actions = false;
  children = false;
});

afterEach(() => {
  app?.destroy();
  app = undefined;
  document.body.replaceChildren();
  document.documentElement.removeAttribute("style");
  Reflect.deleteProperty(window, slot);
  vi.restoreAllMocks();
});

it("reads projection after the view check and folds the inner header", async () => {
  let view: HostView = "pending";
  let notify: ((next: HostView, late: boolean) => void) | undefined;
  const unsubscribe = vi.fn();
  const release = vi.fn();
  Object.assign(window, { [slot]: {
    view: () => view,
    answered: () => view !== "pending",
    claim: () => true,
    release,
    subscribe(fn: typeof notify) { notify = fn; return unsubscribe; },
  } });
  vi.spyOn(Element.prototype, "getClientRects").mockReturnValue([{ width: 44, height: 44 }] as unknown as DOMRectList);
  app = await createApplication({ providers: [provideZonelessChangeDetection()] });
  const host = document.createElement("div");
  document.body.append(host);
  const fixture = createComponent(Consumer, { hostElement: host, environmentInjector: app.injector });
  app.attachView(fixture.hostView);
  app.tick();
  const header = host.querySelector("header")!;
  expect(header.dataset.stHeaderView).toBe("pending");
  view = "collapsed";
  notify?.(view, false);
  expect(header.dataset.stHeaderView).toBe("collapsed");
  expect(host.querySelector("st-header")!.hasAttribute("data-st-header-view")).toBe(false);
  expect(trigger()).toBeNull();

  fixture.instance.actions = true;
  fixture.changeDetectorRef.detectChanges();
  expect(trigger()?.getAttribute("aria-controls")).toBe(header.id);
  expect(header.id).toMatch(/^st-page-header-/);
  expect(host.querySelector("st-header")?.id).toBe("guide");
  expect(host.querySelectorAll("#guide")).toHaveLength(1);
  const field = host.querySelector("input")!;
  expect(field.closest(".st-header__actions")).not.toBeNull();
  trigger()!.click();
  expect(document.activeElement).toBe(field);
  field.value = "saved";
  document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
  expect(document.activeElement).toBe(trigger());
  trigger()!.click();
  expect(field.value).toBe("saved");

  view = "full";
  notify?.(view, false);
  expect(trigger()).toBeNull();
  fixture.instance.hostMode = "preserve";
  fixture.changeDetectorRef.detectChanges();
  expect(unsubscribe).toHaveBeenCalledTimes(1);
  expect(release).toHaveBeenCalledTimes(1);
  expect(header.classList.contains("st-header--preserve")).toBe(true);

  view = "collapsed";
  fixture.instance.actions = false;
  fixture.instance.children = true;
  fixture.instance.hostMode = "auto";
  fixture.changeDetectorRef.detectChanges();
  expect(trigger()).not.toBeNull();
  const content = host.querySelector(".st-header__content")!;
  expect(content.childElementCount).toBe(0);
  expect(content.textContent?.trim()).toBe("Guide contents");
  trigger()!.click();
  expect(header.dataset.stHeaderView).toBe("sheet");
  fixture.destroy();
  expect(trigger()).toBeNull();
  expect(unsubscribe).toHaveBeenCalledTimes(2);
  expect(release).toHaveBeenCalledTimes(2);
});
