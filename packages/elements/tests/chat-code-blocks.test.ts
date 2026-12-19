// @vitest-environment jsdom
import { afterEach, beforeAll, expect, it, vi } from "vitest";
import type { StChatTerminalOutput, StChatToolCall } from "../src/element/dom/chat-code.js";

beforeAll(async () => { await import("../dist/chat-code.js"); });
afterEach(() => document.body.replaceChildren());

function toolCall() {
  const element = document.createElement("st-chat-tool-call") as StChatToolCall;
  Object.assign(element, { toolCallId: "t1", toolName: "bash", status: "running", summary: "npm test",
    args: { command: "<script>alert(1)</script>" }, duration: 1500 });
  document.body.append(element);
  const root = element.shadowRoot!;
  return { element, root, toggle: root.querySelector<HTMLButtonElement>(".st-chatToolCall__toggle")! };
}

it("escapes arguments and results and exposes an accessible toggle", () => {
  const { root, toggle } = toolCall();
  expect(root.querySelector("script")).toBeNull();
  expect(root.querySelector("code")?.textContent).toContain("<script>alert(1)</script>");
  expect(toggle.getAttribute("aria-expanded")).toBe("true");
  expect(toggle.getAttribute("aria-controls")).toBe(root.querySelector(".st-chatToolCall__body")?.id);
  expect(root.querySelector("section")?.getAttribute("aria-busy")).toBe("true");
  expect(root.querySelector(".st-chatToolCall__duration")?.textContent).toBe("Duration: 1.5 s");
  expect(root.querySelector(".st-tag")?.className).toContain("st-tag--info");
});

it("replaces the result in place, keeps a local expansion and shows truncation", () => {
  const { element, root, toggle } = toolCall();
  const events: unknown[] = [];
  element.addEventListener("st-tool-toggle", (event) => events.push(event.detail));
  toggle.click();
  expect(events).toEqual([{ toolCallId: "t1", expanded: false }]);
  expect(root.querySelector<HTMLElement>(".st-chatToolCall__body")?.hidden).toBe(true);
  const code = root.querySelectorAll("code")[1]!;
  element.assign({ status: "failed", result: "partial <output>", truncated: true });
  expect(root.querySelectorAll("code")[1]).toBe(code);
  expect(code.textContent).toBe("partial <output>");
  expect(toggle.getAttribute("aria-expanded")).toBe("false");
  expect(root.querySelector("section")?.className).toContain("st-chatToolCall--failed");
  expect(root.querySelector("section")?.hasAttribute("aria-busy")).toBe(false);
  // The notice sits outside the collapsed body, so it stays visible.
  const notice = root.querySelector<HTMLElement>(".st-chatToolCall__notice")!;
  expect(notice.closest(".st-chatToolCall__body")).toBeNull();
  expect(notice.hidden).toBe(false);
  expect(notice.textContent).toBe("Output truncated");
});

it("disables the toggle when there is nothing to expand", () => {
  const element = document.createElement("st-chat-tool-call") as StChatToolCall;
  element.assign({ toolCallId: "t2", toolName: "noop", status: "completed" });
  document.body.append(element);
  expect(element.shadowRoot!.querySelector("button")?.disabled).toBe(true);
});

it("renders static terminal output with local expansion, exit state and copy", async () => {
  const writeText = vi.fn(async () => undefined);
  Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
  const element = document.createElement("st-chat-terminal-output") as StChatTerminalOutput;
  element.assign({ command: "npm test", output: Array.from({ length: 5 }, (_, i) => `<${i}>`).join("\n"),
    exitCode: 1, maxLines: 2, truncated: true, locale: "fr" });
  document.body.append(element);
  const root = element.shadowRoot!;
  const output = root.querySelector("pre code")!;
  expect(output.textContent).toBe("<0>\n<1>");
  expect(root.querySelector(".st-tag")?.textContent).toBe("Code 1");
  expect(root.querySelector(".st-chatTerminal__truncated")?.textContent).toBe("Sortie tronquée");
  const more = root.querySelector<HTMLButtonElement>(".st-chatTerminal__moreButton")!;
  expect(more.getAttribute("aria-controls")).toBe("output");
  more.click();
  expect(more.getAttribute("aria-expanded")).toBe("true");
  expect(output.textContent?.split("\n")).toHaveLength(5);
  root.querySelector<HTMLButtonElement>(".st-chatTerminal__copy")!.click();
  await vi.waitFor(() => expect(writeText).toHaveBeenCalledWith("$ npm test\n" + element.output));
  element.copyable = false;
  expect(root.querySelector<HTMLElement>(".st-chatTerminal__copy")?.hidden).toBe(true);
});
