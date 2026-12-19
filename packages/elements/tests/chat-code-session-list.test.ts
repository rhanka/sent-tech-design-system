// @vitest-environment jsdom
import { afterEach, beforeAll, expect, it } from "vitest";
import type { StChatSessionList } from "../src/element/dom/chat-code.js";

beforeAll(async () => { await import("../dist/chat-code.js"); });
afterEach(() => document.body.replaceChildren());

const groups = () => [
  { id: "ws-1", label: "Workstation 1", description: "online", tone: "success" as const, sessions: [
    { id: "a", title: "Refactor", agent: "claude", status: "working", relativeTime: "now" },
    { id: "b", title: "Review", agent: "codex", status: "blocked", disabled: true }
  ] },
  { id: "ws-2", label: "Workstation 2", sessions: [{ id: "c", title: "Docs", status: "custom" }] }
];

function list() {
  const element = document.createElement("st-chat-session-list") as StChatSessionList;
  element.groups = groups();
  document.body.append(element);
  const events: string[] = [];
  element.addEventListener("st-session-select", (event) => {
    expect(event.bubbles && event.composed).toBe(true);
    events.push(event.detail.id);
  });
  const row = (id: string) => element.shadowRoot!.querySelector<HTMLButtonElement>(`[data-session-id="${id}"]`)!;
  return { element, events, row, root: element.shadowRoot! };
}

it("renders labelled groups, statuses, agents and one tab stop", () => {
  const { root, row } = list();
  expect(root.querySelector("nav")?.getAttribute("aria-label")).toBe("Sessions");
  const headings = [...root.querySelectorAll("h3")].map((heading) => heading.textContent);
  expect(headings).toEqual(["Workstation 1online", "Workstation 2"]);
  expect(root.querySelector('[role="group"]')?.getAttribute("aria-labelledby")).toBe("group-ws-1");
  expect(row("a").textContent).toContain("Working");
  expect(row("a").textContent).toContain("claude");
  expect(row("c").textContent).toContain("custom");
  expect(row("b").getAttribute("aria-disabled")).toBe("true");
  expect([...root.querySelectorAll("button")].map((button) => button.tabIndex)).toEqual([0, -1, -1]);
});

it("emits one selection event per click and ignores disabled rows", () => {
  const { element, events, row } = list();
  row("b").click();
  row("c").click();
  expect(events).toEqual(["c"]);
  expect(element.activeId).toBe("c");
  expect(row("c").getAttribute("aria-current")).toBe("true");
  expect(row("c").tabIndex).toBe(0);
});

it("keeps the host as source of truth in controlled mode", () => {
  const { element, events, row } = list();
  element.controlled = true;
  element.activeId = "a";
  row("c").click();
  expect(events).toEqual(["c"]);
  expect(row("a").getAttribute("aria-current")).toBe("true");
  expect(row("c").hasAttribute("aria-current")).toBe(false);
  element.activeId = "c";
  expect(row("c").getAttribute("aria-current")).toBe("true");
});

it("keeps row identity across live changes and returns focus when a focused row is omitted", () => {
  const { element, row, root } = list();
  element.activeId = "c";
  const kept = row("a");
  kept.focus();
  const next = groups();
  next[0]!.sessions[0]!.title = "Refactor (2)";
  element.groups = next;
  expect(row("a")).toBe(kept);
  expect(root.activeElement).toBe(kept);
  expect(kept.textContent).toContain("Refactor (2)");
  next[0]!.sessions.shift();
  element.groups = [...next];
  expect(root.activeElement).toBe(row("c"));
  element.groups = [];
  expect(root.querySelector(".st-chatSessionList__empty")?.textContent).toBe("No session");
});

it("moves focus with the arrow keys over enabled rows", () => {
  const { row, root } = list();
  row("a").focus();
  row("a").dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true, composed: true }));
  expect(root.activeElement).toBe(row("c"));
  row("c").dispatchEvent(new KeyboardEvent("keydown", { key: "Home", bubbles: true, composed: true }));
  expect(root.activeElement).toBe(row("a"));
});
