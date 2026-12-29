import { cleanup, render } from "@testing-library/svelte";
import { createRawSnippet, tick } from "svelte";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import Header from "./lib/Header.svelte";
import { HOST_NS, type HostView } from "./lib/host-bridge.js";

const slot = Symbol.for(HOST_NS);
const selectButton = () => document.querySelector<HTMLButtonElement>(".st-header__page-button");
const actions = createRawSnippet(() => ({ render: () => '<input aria-label="Page field">' }));

let state: HostView;
let subscriber: ((next: HostView, late: boolean) => void) | undefined;
const release = vi.fn();
const unsubscribe = vi.fn();

function publish(next: HostView) {
  state = next;
  subscriber?.(next, false);
}

beforeEach(() => {
  state = "pending";
  let claimed = false;
  release.mockImplementation(() => { claimed = false; });
  unsubscribe.mockImplementation(() => { subscriber = undefined; });
  Object.assign(window, { [slot]: {
    view: () => state,
    answered: () => state !== "pending",
    claim() {
      if (claimed) return false;
      claimed = true;
      return true;
    },
    release,
    subscribe(fn: typeof subscriber) {
      subscriber = fn;
      return unsubscribe;
    },
  } });
  vi.spyOn(Element.prototype, "getClientRects").mockReturnValue([{ width: 44, height: 44 }] as unknown as DOMRectList);
});

afterEach(() => {
  cleanup();
  Reflect.deleteProperty(window, slot);
  document.documentElement.removeAttribute("style");
  vi.restoreAllMocks();
  release.mockClear();
  unsubscribe.mockClear();
});

it("folds without a button for brand and title only", async () => {
  const { container } = render(Header, { title: "Guide" });
  await tick();
  const header = container.querySelector("header")!;
  expect(header.dataset.stHeaderView).toBe("pending");
  publish("collapsed");
  expect(header.dataset.stHeaderView).toBe("collapsed");
  expect(selectButton()).toBeNull();
  publish("full");
  expect(header.dataset.stHeaderView).toBeUndefined();
  expect(header.classList.contains("st-header--hosted")).toBe(true);
});

it("retains the sheet nodes, manages focus and releases on input changes or removal", async () => {
  const rendered = render(Header, { id: "guide-header", title: "Guide", actions });
  await tick();
  publish("full");
  const field = rendered.getByLabelText("Page field") as HTMLInputElement;
  field.focus();
  publish("collapsed");
  const button = selectButton()!;
  expect(button.getAttribute("aria-label")).toBe("Actions et navigation de la page");
  expect(button.getAttribute("aria-controls")).toBe("guide-header");
  expect(document.activeElement).toBe(button);
  button.click();
  expect(document.activeElement).toBe(field);
  field.value = "keep this";
  document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
  expect(document.activeElement).toBe(button);
  button.click();
  expect(rendered.getByLabelText("Page field")).toBe(field);
  expect(field.value).toBe("keep this");
  await rendered.rerender({ hostMode: "preserve" });
  expect(document.activeElement).toBe(field);
  expect(selectButton()).toBeNull();
  expect(unsubscribe).toHaveBeenCalledTimes(1);
  expect(release).toHaveBeenCalledTimes(1);
  await rendered.rerender({ hostMode: "auto" });
  expect(selectButton()).not.toBeNull();
  rendered.unmount();
  expect(selectButton()).toBeNull();
  expect(unsubscribe).toHaveBeenCalledTimes(2);
  expect(release).toHaveBeenCalledTimes(2);
});

it("leaves the sheet open when a custom modal handles Escape synchronously", async () => {
  state = "collapsed";
  render(Header, { actions });
  await tick();
  const button = selectButton()!;
  button.click();
  const modal = document.createElement("div");
  modal.setAttribute("role", "dialog");
  modal.setAttribute("aria-modal", "true");
  modal.addEventListener("keydown", () => modal.remove(), { once: true });
  document.body.append(modal);
  modal.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
  expect(modal.isConnected).toBe(false);
  expect(button.getAttribute("aria-expanded")).toBe("true");
  document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
  expect(button.getAttribute("aria-expanded")).toBe("false");
});
