// @vitest-environment jsdom
import { afterEach, beforeAll, expect, it, vi } from "vitest";
import { createRawSnippet, mount, tick, unmount } from "svelte";
import LoginScreen from "../../components-svelte/src/lib/LoginScreen.svelte";

beforeAll(async () => {
  // Exercise the shipped entry and an element configured before lazy registration.
  const early = document.createElement("st-login-screen");
  early.providers = [{ id: "acme", label: "Acme" }];
  early.labels = { title: "Welcome" };
  early.busy = true;
  early.registerHref = "/join";
  document.body.append(early);
  await import("../dist/login.js");
  expect(early.shadowRoot?.querySelector("h1")?.textContent).toBe("Welcome");
  expect(early.shadowRoot?.querySelector("[data-provider]")?.getAttribute("data-provider")).toBe("acme");
  expect(early.hasAttribute("busy")).toBe(true);
  early.busy = false;
  expect(early.shadowRoot?.querySelector('a[href="/join"]')).toBeTruthy();
  early.remove();
});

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
    expect(root.querySelectorAll(state === "busy" ? 'button[aria-disabled="true"]:enabled' : "button:disabled")).toHaveLength(2);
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

it("links only a same-origin sheet when adoption is unavailable", () => {
  const { root, element } = host();
  const link = root.querySelector<HTMLLinkElement>('link[rel="stylesheet"]')!;
  expect(link.href).toBe(location.origin + "/login.css");
  element.setAttribute("stylesheet-href", "/assets/login.css");
  expect(link.href).toBe(location.origin + "/assets/login.css");
  for (const href of ["//example.invalid/style.css", "https://[", "data:text/css,"]) {
    element.setAttribute("stylesheet-href", href);
    expect(link.href).toBe(location.origin + "/login.css");
  }
  expect(root.querySelectorAll("link")).toHaveLength(1);
  expect(root.querySelector("style, [style]")).toBeNull();
});

it("still renders when an opaque origin cannot supply a same-origin sheet", () => {
  vi.stubGlobal("origin", "null");
  try {
    const { root, element } = host();
    element.setAttribute("stylesheet-href", "https://example.invalid/login.css");
    expect(root.querySelector("link")).toBeNull();
    expect(root.querySelector("h1")?.textContent).toBeTruthy();
  } finally {
    vi.unstubAllGlobals();
  }
});

it("ships the standard Google mark", () => {
  const { root } = host();
  expect([...root.querySelectorAll("svg path")].map(path => path.getAttribute("fill")))
    .toEqual(["#4285F4", "#34A853", "#FBBC05", "#EA4335"]);
});

it("only defaults to Google when the providers attribute is absent", () => {
  const { element, root } = host();
  for (const value of ["", "[", "null", "{}", '[null,{},{"id":"","label":"Invalid"}]']) {
    element.setAttribute("providers", value);
    expect(element.providers).toEqual([]);
    expect(root.querySelector("[data-provider]")).toBeNull();
  }
  element.removeAttribute("providers");
  expect(element.providers).toEqual([{ id: "google", label: "Google" }]);
});

it("keeps keyboard focus and blocks activation throughout busy state", () => {
  const { element, root } = host();
  const action = vi.fn();
  for (const name of ["st-passkey", "st-provider", "st-register", "st-lost-device"]) {
    element.addEventListener(name, action);
  }
  for (const control of root.querySelectorAll<HTMLElement>("button,a")) {
    control.focus();
    element.busy = true;
    expect(root.activeElement).toBe(control);
    expect(control.getAttribute("aria-disabled")).toBe("true");
    expect(root.querySelector('[role="status"]')?.textContent).toBe("Connexion…");
    control.click();
    element.busy = false;
    expect(root.activeElement).toBe(control);
  }
  expect(action).not.toHaveBeenCalled();
});

it("follows an unhandled link and propagates cancellation to the native click", async () => {
  const { element, root } = host();
  const link = root.querySelector("a")!;
  element.lostDeviceHref = "#recover";
  link.click();
  await vi.waitFor(() => expect(location.hash).toBe("#recover"));
  element.lostDeviceHref = "#cancelled";
  element.addEventListener("st-lost-device", event => event.preventDefault());
  const click = new MouseEvent("click", { bubbles: true, cancelable: true });
  expect(link.dispatchEvent(click)).toBe(false);
  expect(click.defaultPrevented).toBe(true);
  expect(location.hash).toBe("#recover");
  history.replaceState(null, "", "/");
});

// Compare the composed tree, including assigned content, text nodes, URL,
// accessibility and SVG attributes. Ignore compiler hashes and hidden branches.
function tree(node: Node): unknown[] {
  if (node.nodeType === Node.TEXT_NODE) return node.textContent?.trim() ? [node.textContent.trim()] : [];
  if (!(node instanceof Element) || node.hasAttribute("hidden")) return [];
  if (node instanceof HTMLSlotElement) return node.assignedNodes({ flatten: true }).flatMap(tree);
  return [{
    tag: node.localName,
    classes: [...node.classList].filter(c => !c.startsWith("svelte-")).sort(),
    attrs: Object.fromEntries([...node.attributes]
      .filter(attr => !["class", "slot", "style"].includes(attr.name))
      .map(attr => [attr.name, attr.value])),
    children: [...node.childNodes].flatMap(tree)
  }];
}

it.each([
  {},
  { locale: "en" as const, busy: true, error: "  Retry  ",
    providers: [{ id: "google", label: "Google" }, { id: "acme", label: "Acme" }] },
  { providers: [], disabled: true },
  { busy: true, disabled: true, labels: { busy: "Waiting…" }, slots: true },
  { labels: { title: "Welcome", subtitle: "Hello", passkey: "Continue", provider: "Use {label}",
    register: "Join", lostDevice: "Recover", divider: "OR" }, error: "   ",
    lostDeviceHref: "/recover", registerHref: "/join", slots: true },
  { providers: [], slots: true },
  { providers: [{ id: "acme", label: "First" }, { id: "acme", label: "Second" }, { id: "blank", label: " " }] }
])("matches Svelte for %j", async ({ slots, ...props }) => {
  const { element, root } = host();
  Object.assign(element, props);
  const target = document.createElement("div");
  document.body.append(target);
  const snippet = (html: string) => createRawSnippet(() => ({ render: () => html }));
  if (slots) {
    element.innerHTML = '<strong slot="brand">Remote</strong><i slot="glyph-google">G</i>' +
      '<input slot="email" type="email" aria-label="Email">';
  }
  const instance = mount(LoginScreen, { target, props: { ...props, ...(slots && {
    brand: snippet("<strong>Remote</strong>"), providerGlyph: snippet("<i>G</i>"),
    email: snippet('<input type="email" aria-label="Email">')
  }) } });
  try {
    await tick();
    expect(tree(root.querySelector(".st-login")!)).toEqual(tree(target.querySelector(".st-login")!));
  } finally {
    await unmount(instance);
  }
});
