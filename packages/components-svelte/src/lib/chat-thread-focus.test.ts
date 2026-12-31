// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, expect, it } from "vitest";
import { focusChatThread } from "./chat-thread-focus.js";

afterEach(() => document.body.replaceChildren());

it("restores the focus indicator on the first key and on later keyboard visits", () => {
  const thread = document.createElement("section");
  thread.setAttribute("role", "log");
  const control = document.createElement("button");
  document.body.append(thread, control);

  focusChatThread(thread);
  expect(document.activeElement).toBe(thread);
  expect(thread.dataset.stChatFocus).toBe("programmatic");

  thread.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true }));
  expect(document.activeElement).toBe(thread);
  expect(thread.dataset.stChatFocus).toBe("keyboard");

  focusChatThread(thread);
  expect(thread.dataset.stChatFocus).toBe("programmatic");
  control.focus();
  expect(thread.dataset.stChatFocus).toBeUndefined();
  expect(thread.hasAttribute("tabindex")).toBe(false);

  thread.tabIndex = 0;
  focusChatThread(thread);
  control.focus();
  expect(thread.tabIndex).toBe(0);
});

it.each(["angular", "preact", "react", "vue"])("%s shares the programmatic focus behavior", framework => {
  const canonical = readFileSync(resolve("src/lib/chat-thread-focus.ts"), "utf8");
  const port = resolve(`../components-${framework}/src/chat-thread-focus.ts`);
  expect(readFileSync(port, "utf8")).toBe(canonical);
});
