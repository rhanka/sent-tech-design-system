import { createApp, h, KeepAlive, nextTick, reactive, ref, type App } from "vue";
import { afterEach, expect, it, vi } from "vitest";
import Header from "./Header.vue";
import { bindHeader } from "./header-host.js";
import { HOST_NS, type HostView } from "./host-bridge.js";

const slot = Symbol.for(HOST_NS);
const trigger = () => document.querySelector<HTMLButtonElement>(".st-header__page-button");
let app: App | undefined;

afterEach(() => {
  app?.unmount();
  app = undefined;
  document.body.replaceChildren();
  document.documentElement.removeAttribute("style");
  Reflect.deleteProperty(window, slot);
  vi.restoreAllMocks();
});

it("preserves the sheet nodes and finds supplied slots, even when empty", async () => {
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
  const props = reactive({ hostMode: "auto" as "auto" | "preserve", content: "none" });
  const root = document.createElement("div");
  document.body.append(root);
  app = createApp(() => h(Header, {
    id: "guide", title: "Guide", navigation: [], hostMode: props.hostMode,
  }, props.content === "empty-action" ? { actions: () => [] } : props.content === "default" ? {
    default: () => h("input", { "aria-label": "Search guide" }),
  } : {}));
  app.mount(root);
  const header = root.querySelector("header")!;
  expect(header.dataset.stHeaderView).toBe("pending");
  view = "collapsed";
  notify?.(view, false);
  expect(header.dataset.stHeaderView).toBe("collapsed");
  expect(trigger()).toBeNull();

  props.content = "empty-action";
  await nextTick();
  expect(trigger()?.getAttribute("aria-controls")).toBe("guide");
  props.content = "default";
  await nextTick();
  const field = root.querySelector("input")!;
  trigger()!.click();
  expect(document.activeElement).toBe(field);
  field.value = "saved";
  document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
  expect(document.activeElement).toBe(trigger());
  trigger()!.click();
  expect(root.querySelector("input")).toBe(field);
  expect(field.value).toBe("saved");

  view = "full";
  notify?.(view, false);
  expect(trigger()).toBeNull();
  props.hostMode = "preserve";
  await nextTick();
  expect(unsubscribe).toHaveBeenCalledTimes(1);
  expect(release).toHaveBeenCalledTimes(1);
  expect(header.classList.contains("st-header--preserve")).toBe(true);
  view = "collapsed";
  props.hostMode = "auto";
  await nextTick();
  expect(trigger()).not.toBeNull();
  app.unmount();
  app = undefined;
  expect(trigger()).toBeNull();
  expect(unsubscribe).toHaveBeenCalledTimes(2);
  expect(release).toHaveBeenCalledTimes(2);
});

it("releases the claim and removes the page button when KeepAlive caches Header", async () => {
  let claimed = false;
  Object.assign(window, { [slot]: {
    view: () => "collapsed",
    claim() {
      if (claimed) return false;
      claimed = true;
      return true;
    },
    release() { claimed = false; },
    subscribe() { return () => {}; },
  } });
  const cached = ref(true);
  const root = document.body.appendChild(document.createElement("div"));
  const navigation = [{ label: "Guide", href: "#guide" }];
  const OtherPage = { render: () => h(Header, { navigation }) };
  app = createApp(() => h(KeepAlive, null, () => cached.value
    ? h(Header, { navigation })
    : h(OtherPage)));
  app.mount(root);
  const header = root.querySelector("header");
  expect(trigger()).not.toBeNull();

  cached.value = false;
  await nextTick();
  expect(root.querySelector("header")).not.toBe(header);
  expect(root.querySelectorAll(".st-header__page-button")).toHaveLength(1);
  expect(root.querySelector("header")?.dataset.stHeaderView).toBe("collapsed");

  cached.value = true;
  await nextTick();
  expect(root.querySelector("header")).toBe(header);
  expect(root.querySelectorAll(".st-header__page-button")).toHaveLength(1);
  expect(header?.dataset.stHeaderView).toBe("collapsed");
});

it.each([false, true])("restores pending focus only if it stayed on body (moved: %s)", (moved) => {
  let notify: ((next: HostView, late: boolean) => void) | undefined;
  Object.assign(window, { [slot]: {
    view: () => "pending",
    claim: () => true,
    release() {},
    subscribe(fn: typeof notify) { notify = fn; return () => {}; },
  } });
  vi.spyOn(Element.prototype, "getClientRects").mockReturnValue([{}] as unknown as DOMRectList);
  const header = document.body.appendChild(document.createElement("header"));
  const field = header.appendChild(document.createElement("input"));
  const outside = document.body.appendChild(document.createElement("button"));
  field.focus();
  const binding = bindHeader(header)!;
  try {
    binding.update("auto", true);
    expect(document.activeElement).toBe(document.body);
    if (moved) outside.focus();
    notify?.("full", false);
    expect(document.activeElement).toBe(moved ? outside : field);
  } finally {
    binding.destroy();
  }
});
