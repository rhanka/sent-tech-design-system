// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { mount, unmount } from "svelte";
import LoginScreen from "../../components-svelte/src/lib/LoginScreen.svelte";
import "../src/element/dom/login.js";

afterEach(() => document.body.replaceChildren());

function host() {
  const element = document.createElement("st-login-screen");
  document.body.append(element);
  return { element, root: element.shadowRoot! };
}

it("dispatches composed, bubbling events and lets the host intercept real links", () => {
  const { element, root } = host();
  element.registerHref = "/join";
  expect(root.querySelectorAll("h1")).toHaveLength(1);
  expect(root.querySelector('[role="separator"]')?.textContent?.trim()).toBe("ou");
  expect(root.querySelectorAll("a[href]")).toHaveLength(2);
  expect(root.querySelector('a[href="/join"]')).toBeTruthy();
  expect(root.querySelectorAll('button[type="button"]')).toHaveLength(2);
  const names = ["st-passkey", "st-lost-device", "st-register", "st-provider"];
  const events: CustomEvent[] = [];
  for (const name of names) document.body.addEventListener(name, event => {
    event.preventDefault();
    events.push(event as CustomEvent);
  }, { once: true });
  for (const action of root.querySelectorAll<HTMLElement>("button,a")) action.click();
  expect(events.map(event => event.type)).toEqual(names);
  expect(events.every(event => event.composed && event.defaultPrevented)).toBe(true);
  expect(events[3]?.detail).toEqual({ id: "google" });
});

it("updates labels, states, providers and slots in place", async () => {
  const { element, root } = host();
  element.locale = "en";
  element.setAttribute("labels", '{"title":"Welcome","provider":"Use {label}"}');
  element.providers = [{ id: "acme", label: "Acme" }];
  expect(root.querySelector("h1")?.textContent).toBe("Welcome");
  expect(root.querySelector("[data-provider]")?.textContent).toContain("Use Acme");
  element.providers = [{ id: "acme", label: "Team" }];
  expect(root.querySelector('slot[name="glyph-acme"]')?.textContent).toBe("T");
  const action = vi.fn();
  element.addEventListener("st-provider", action);
  root.querySelector<HTMLButtonElement>("[data-provider]")!.click();
  expect(action.mock.calls[0]?.[0].detail.id).toBe("acme");
  element.error = "<b>Retry</b>";
  expect(root.querySelector('[role="alert"]')?.textContent).toBe("<b>Retry</b>");
  expect(root.querySelector("b")).toBeNull();
  for (const state of ["busy", "disabled"] as const) {
    element[state] = true;
    if (state === "busy") expect(root.querySelector("button")?.textContent).toBe("Signing in…");
    expect(root.querySelectorAll("button:disabled")).toHaveLength(2);
    expect(root.querySelectorAll('a[aria-disabled="true"]:not([href])')).toHaveLength(2);
    root.querySelector<HTMLButtonElement>("[data-provider]")!.click();
    element[state] = false;
  }
  expect(action).toHaveBeenCalledOnce();
  element.providers = [];
  expect(root.querySelector('[role="separator"]:not([hidden])')).toBeNull();
  element.innerHTML = '<strong slot="brand">Remote</strong><input slot="email" type="email">';
  await Promise.resolve();
  expect(root.querySelector('[role="separator"]:not([hidden])')).toBeTruthy();
  expect(root.querySelector<HTMLSlotElement>('slot[name="brand"]')!.assignedElements()).toHaveLength(1);
});

// Compare the rendered tree, ignoring compiler scope hashes and flattening
// native slots. Preserve every DS class, nesting level, role and action order.
function tree(el: Element): unknown[] {
  if (el.hasAttribute("hidden")) return [];
  const children = Array.from(el.children).flatMap(tree);
  if (el.localName === "slot") return children;
  return [{
    tag: el.localName, classes: [...el.classList].filter(c => !c.startsWith("svelte-")).sort(),
    role: el.getAttribute("role"), text: children.length ? undefined : el.textContent?.replace(/\s+/g, " ").trim(), children
  }];
}

it.each([{}, { locale: "en" as const, busy: true, error: "Retry",
  providers: [{ id: "google", label: "Google" }, { id: "acme", label: "Acme" }] },
  { providers: [], disabled: true }])("matches the Svelte DOM and classes for %j", async props => {
  const { element, root } = host();
  Object.assign(element, props);
  const target = document.createElement("div");
  document.body.append(target);
  const instance = mount(LoginScreen, { target, props });
  try {
    expect(tree(root.querySelector(".st-login")!)).toEqual(tree(target.querySelector(".st-login")!));
  } finally {
    await unmount(instance);
  }
});
