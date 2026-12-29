import { createApp, h, nextTick, reactive, type App } from "vue";
import { afterEach, expect, it, vi } from "vitest";
import Header from "./Header.vue";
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
