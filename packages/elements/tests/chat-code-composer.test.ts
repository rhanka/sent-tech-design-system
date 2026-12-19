// @vitest-environment jsdom
import { afterEach, beforeAll, expect, it } from "vitest";
import type { StChatComposer } from "../src/element/dom/chat-code.js";

beforeAll(async () => { await import("../dist/chat-code.js"); });
afterEach(() => document.body.replaceChildren());

function composer(extra: Partial<StChatComposer> = {}) {
  const element = document.createElement("st-chat-composer") as StChatComposer;
  element.assign({ inputAriaLabel: "Message to the agent", sendLabel: "Send", stoppable: true, ...extra });
  document.body.append(element);
  const root = element.shadowRoot!;
  const input = root.querySelector("textarea")!;
  const events: Array<[string, unknown]> = [];
  for (const name of ["st-submit", "st-draft-change", "st-stop"] as const) {
    element.addEventListener(name, (event) => {
      expect(event.bubbles && event.composed).toBe(true);
      events.push([name, event.detail]);
    });
  }
  const type = (value: string) => { input.value = value; input.dispatchEvent(new Event("input", { bubbles: true })); };
  const key = (init: KeyboardEventInit) => input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true, ...init }));
  const [stop, send] = [...root.querySelectorAll("button")];
  return { element, root, input, events, type, key, stop: stop!, send: send! };
}

it("sends literal drafts once per gesture without auto-clear in Remote mode", () => {
  const { element, input, events, type, key, send } = composer({ clearOnSubmit: false, preserveWhitespace: true });
  expect(input.getAttribute("aria-label")).toBe("Message to the agent");
  expect(send.disabled).toBe(true);
  type("  line 1\n\tline 2  ");
  expect(element.value).toBe("  line 1\n\tline 2  ");
  expect(key({})).toBe(false);
  send.click();
  expect(events).toEqual([
    ["st-draft-change", { value: "  line 1\n\tline 2  " }],
    ["st-submit", { message: "  line 1\n\tline 2  ", source: "keyboard" }],
    ["st-submit", { message: "  line 1\n\tline 2  ", source: "submit" }]
  ]);
  expect(input.value).toBe("  line 1\n\tline 2  ");
});

it("inserts newlines with Shift+Enter, never sends during IME composition and trims by default", () => {
  const { input, events, type, key } = composer();
  type("  hello  ");
  expect(key({ shiftKey: true })).toBe(true);
  expect(key({ isComposing: true })).toBe(true);
  expect(events.filter(([name]) => name === "st-submit")).toEqual([]);
  key({});
  expect(events.at(-1)).toEqual(["st-submit", { message: "hello", source: "keyboard" }]);
  expect(input.value).toBe("");
});

it("blocks sending while busy or disabled and enables Stop only for a busy turn", () => {
  const { element, input, events, type, key, stop, send } = composer();
  type("next");
  element.busy = true;
  key({});
  send.click();
  expect(send.disabled).toBe(true);
  expect(stop.disabled).toBe(false);
  stop.click();
  element.busy = false;
  expect(stop.disabled).toBe(true);
  stop.click();
  element.disabled = true;
  expect(input.disabled).toBe(true);
  key({});
  expect(events.filter(([name]) => name !== "st-draft-change")).toEqual([["st-stop", null]]);
  element.stoppable = false;
  expect(stop.hidden).toBe(true);
});

it("keeps the caret when the host echoes the value and shows an error", () => {
  const { element, root, input, type } = composer();
  type("draft");
  input.setSelectionRange(2, 2);
  element.value = "draft";
  expect(input.selectionStart).toBe(2);
  element.value = "restored";
  expect(input.value).toBe("restored");
  element.error = "Not delivered";
  expect(root.querySelector('[role="alert"]')?.textContent).toBe("Not delivered");
  expect(input.getAttribute("aria-describedby")).toBe("error");
});
