// @vitest-environment jsdom
// Paths are relative to the package root, where Vitest runs.
import { readFileSync } from "node:fs";
import { afterEach, beforeAll, expect, it } from "vitest";
import { deep } from "./support/chat-code-dom.js";

let TAGS: string[] = [];


beforeAll(async () => {
  // Properties assigned before registration are replayed through the accessors.
  const early = document.createElement("st-chat-tool-call");
  early.toolName = "bash";
  early.status = "running";
  early.args = { command: "ls" };
  document.body.append(early);
  // Browsers route a pre-upgrade `el.role = "user"` to ARIAMixin, i.e. a role attribute.
  const message = document.createElement("st-chat-message");
  message.setAttribute("role", "user");
  message.content = "Hi";
  document.body.append(message);
  TAGS = Object.keys((await import("../dist/chat-code.js")).chatCodeElements);
  expect(Object.hasOwn(early, "toolName")).toBe(false);
  expect(early.shadowRoot?.querySelector(".st-chatToolCall__name")?.textContent).toBe("bash");
  expect(early.shadowRoot?.querySelector("code")?.textContent).toContain('"command": "ls"');
  early.remove();
  expect(message.hasAttribute("role")).toBe(false);
  expect(message.shadowRoot?.querySelector("article")?.dataset.role).toBe("user");
  expect(message.shadowRoot?.querySelector("article")?.className).toContain("st-chatMessage--user");
  message.remove();
});

afterEach(() => document.body.replaceChildren());

it("registers every element once, even when the entry is evaluated twice", async () => {
  const first = TAGS.map((tag) => customElements.get(tag));
  expect(first.every(Boolean)).toBe(true);
  const second = "../dist/chat-code.js?second";
  await import(/* @vite-ignore */ second);
  expect(TAGS.map((tag) => customElements.get(tag))).toEqual(first);
});

it("links only a same-origin sheet when adoption is unavailable and never inlines styles", () => {
  const element = document.createElement("st-chat-tool-call");
  document.body.append(element);
  const link = element.shadowRoot!.querySelector<HTMLLinkElement>('link[rel="stylesheet"]')!;
  expect(link.href).toBe(location.origin + "/chat-code.css");
  element.setAttribute("stylesheet-href", "/assets/chat-code.css");
  expect(link.href).toBe(location.origin + "/assets/chat-code.css");
  for (const href of ["//example.invalid/c.css", "https://[", "data:text/css,"]) {
    element.setAttribute("stylesheet-href", href);
    expect(link.href).toBe(location.origin + "/chat-code.css");
  }
  expect(element.shadowRoot!.querySelectorAll("link")).toHaveLength(1);
  for (const tag of TAGS) document.body.append(document.createElement(tag));
  expect(deep(document).filter((node) => node.matches("style, [style]"))).toEqual([]);
});

it("exports the component and element rules as a static stylesheet", () => {
  const css = readFileSync("dist/chat-code.css", "utf8");
  for (const selector of [":host", "[hidden]", ".st-button:focus-visible", ".st-tag--success", ".st-statusDot__dot",
    ".st-chatSessionList__item", ".st-chatThread", ".st-chatMessage--code", ".st-chatToolCall__toggle",
    ".st-chatTerminal__output", ".st-chatRequest__actions", ".st-chatPermission__tool", ".st-chatQuestion__input", ".st-chatComposer__textarea",
    ".st-chatCode"]) {
    expect(css).toContain(selector);
  }
  expect(css).not.toContain(":global(");
  const js = readFileSync("dist/chat-code.js", "utf8");
  expect(js.replace(/^\/\/#(?:end)?region.*$/gm, "")).not.toMatch(/svelte|<style|\.style\b|textContent\s*=\s*[A-Za-z_$]+CSS/i);
});
