// @vitest-environment jsdom
import { afterEach, beforeAll, expect, it } from "vitest";
import type { ChatMessageProperties, StChatThread } from "../src/element/dom/chat-code.js";
import { deep } from "./support/chat-code-dom.js";

beforeAll(async () => { await import("../dist/chat-code.js"); });
afterEach(() => document.body.replaceChildren());

const turn = (text: string, status: ChatMessageProperties["status"] = "processing"): ChatMessageProperties[] => [
  { id: "u1", role: "user", content: "Run the tests" },
  { id: "a1", role: "assistant", variant: "code", status, blocks: [
    { type: "text", text: "Running." },
    { type: "tool-call", toolCallId: "t1", toolName: "bash", status: "running", args: { cmd: "npm test" } },
    { type: "terminal", id: "out", command: "npm test", output: text },
    { type: "permission", approvalId: "p1", toolCallId: "t2", toolName: "write", choices: ["allow-once", "deny"] },
    { type: "code", code: "<b>not html</b>", language: "html" }
  ] }
];

function thread() {
  const element = document.createElement("st-chat-thread") as StChatThread;
  element.label = "Session";
  element.messages = turn("1");
  document.body.append(element);
  const message = (id: string) => element.shadowRoot!.getElementById(id)!;
  return { element, message, root: element.shadowRoot! };
}

it("renders a labelled log of keyed messages with interleaved blocks", () => {
  const { root, message } = thread();
  const log = root.querySelector('[role="log"]')!;
  expect(log.getAttribute("aria-label")).toBe("Session");
  expect([...root.querySelectorAll("st-chat-message")].map((node) => node.id)).toEqual(["u1", "a1"]);
  const blocks = message("a1").shadowRoot!.querySelector(".st-chatMessage__blocks")!;
  expect([...blocks.children].map((node) => node.localName)).toEqual(
    ["p", "st-chat-tool-call", "st-chat-terminal-output", "st-chat-permission-request", "pre"]);
  expect(blocks.querySelector("pre code")?.innerHTML).toBe("&lt;b&gt;not html&lt;/b&gt;");
  expect(message("a1").shadowRoot!.querySelector("article")?.className).toContain("st-chatMessage--code");
});

it("streams updates in place without replacing nodes or focused controls", () => {
  const { element, message } = thread();
  const assistant = message("a1");
  const blocks = () => [...assistant.shadowRoot!.querySelector(".st-chatMessage__blocks")!.children];
  const before = blocks();
  const toggle = before[1]!.shadowRoot!.querySelector("button")!;
  toggle.focus();
  const count = deep(document).length;
  let output = "";
  for (let index = 0; index < 400; index += 1) {
    output += `line ${index}\n`;
    element.messages = turn(output);
  }
  element.messages = turn(output, "completed");
  expect(message("a1")).toBe(assistant);
  expect(blocks()).toEqual(before);
  expect(before[1]!.shadowRoot!.activeElement).toBe(toggle);
  expect(deep(document).length).toBe(count);
  expect(before[2]!.shadowRoot!.querySelector(".st-chatTerminal__moreButton")?.textContent).toContain("+388");
});

it("reorders, inserts and removes messages by id", () => {
  const { element, root, message } = thread();
  const user = message("u1");
  element.messages = [...turn("1").reverse(), { id: "s1", role: "system", content: "Gap" }];
  expect([...root.querySelectorAll("st-chat-message")].map((node) => node.id)).toEqual(["a1", "u1", "s1"]);
  expect(message("u1")).toBe(user);
  element.messages = [turn("1")[0]!];
  expect([...root.querySelectorAll("st-chat-message")].map((node) => node.id)).toEqual(["u1"]);
});

it("follows the tail only at the bottom and otherwise offers New messages", () => {
  const { element, root } = thread();
  const log = root.querySelector<HTMLElement>('[role="log"]')!;
  const jump = root.querySelector<HTMLButtonElement>(".st-chatThread__newMessages")!;
  let height = 1000;
  Object.defineProperty(log, "scrollHeight", { get: () => height });
  Object.defineProperty(log, "clientHeight", { get: () => 200 });
  element.messages = turn("2");
  expect(log.scrollTop).toBe(1000);
  log.scrollTop = 100;
  log.dispatchEvent(new Event("scroll"));
  height = 1400;
  element.messages = turn("3");
  expect(log.scrollTop).toBe(100);
  expect(jump.hidden).toBe(false);
  expect(jump.textContent).toBe("New messages");
  jump.click();
  expect(log.scrollTop).toBe(1400);
  expect(jump.hidden).toBe(true);
});
