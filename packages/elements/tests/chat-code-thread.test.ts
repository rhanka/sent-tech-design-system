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

it("scrolls on New messages even when autoScroll is false", () => {
  const { element, root } = thread();
  element.autoScroll = false;
  const log = root.querySelector<HTMLElement>('[role="log"]')!;
  const jump = root.querySelector<HTMLButtonElement>(".st-chatThread__newMessages")!;
  Object.defineProperty(log, "scrollHeight", { get: () => 1000 });
  Object.defineProperty(log, "clientHeight", { get: () => 200 });
  element.messages = turn("2");
  expect(log.scrollTop).toBe(0);
  expect(jump.hidden).toBe(false);
  jump.click();
  expect(log.scrollTop).toBe(1000);
  expect(jump.hidden).toBe(true);
});

it("resets optional properties omitted from a later snapshot but keeps local expansion", () => {
  const { element, message } = thread();
  const failing = turn("1", "failed");
  const assistant = failing[1]!;
  assistant.blocks = assistant.blocks!.map((block) =>
    block.type === "permission" ? { ...block, error: "Refused", pending: true }
      : block.type === "tool-call" ? { ...block, summary: "npm test", truncated: true }
      : block);
  element.messages = [failing[0]!, { ...assistant, content: "Done" }];
  const shadow = message("a1").shadowRoot!;
  const children = () => [...shadow.querySelector(".st-chatMessage__blocks")!.children] as HTMLElement[];
  const [, tool, , permission, code] = children();
  const toggle = tool!.shadowRoot!.querySelector<HTMLButtonElement>(".st-chatToolCall__toggle")!;
  toggle.click();
  expect(toggle.getAttribute("aria-expanded")).toBe("false");
  expect(permission!.shadowRoot!.querySelector('[role="alert"]')?.textContent).toBe("Refused");
  expect(code!.dataset.language).toBe("html");
  const plain = turn("1", "completed");
  plain[1]!.blocks = plain[1]!.blocks!.map((block) => block.type === "code" ? { type: "code", code: "x" } : block);
  element.messages = plain;
  expect(children()).toEqual([children()[0], tool, children()[2], permission, code]);
  expect(shadow.querySelector<HTMLElement>(".st-chatMessage__text")?.hidden).toBe(true);
  expect((permission as unknown as { pending?: boolean }).pending).toBeUndefined();
  expect(permission!.shadowRoot!.querySelector<HTMLElement>('[role="alert"]')?.hidden).toBe(true);
  expect(tool!.shadowRoot!.querySelector<HTMLElement>(".st-chatToolCall__summary")?.hidden).toBe(true);
  expect(tool!.shadowRoot!.querySelector<HTMLElement>(".st-chatToolCall__notice")?.hidden).toBe(true);
  expect(toggle.getAttribute("aria-expanded")).toBe("false");
  expect(code!.dataset.language).toBeUndefined();
});
