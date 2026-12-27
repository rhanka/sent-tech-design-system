// @vitest-environment jsdom
import { afterEach, beforeAll, expect, it, vi } from "vitest";
import type { StChatPermissionRequest } from "../src/element/dom/chat-code.js";

beforeAll(async () => { await import("../dist/chat-code.js"); });
afterEach(() => { document.body.replaceChildren(); vi.useRealTimers(); });

const choices = [
  { value: "allow-once", label: "Allow once", variant: "primary" as const },
  { value: "allow-always", label: "Always allow", variant: "secondary" as const },
  { value: "deny", label: "Deny", variant: "ghost" as const }
];

function request(extra: Partial<StChatPermissionRequest> = {}) {
  const element = document.createElement("st-chat-permission-request") as StChatPermissionRequest;
  element.assign({ approvalId: "ap-1", toolCallId: "t1", toolName: "bash", reason: "Run tests",
    detail: "npm test -- <all>", choices, ...extra });
  document.body.append(element);
  const events: unknown[] = [];
  document.addEventListener("st-permission-choice", (event) => {
    expect(event.bubbles && event.composed).toBe(true);
    events.push((event as CustomEvent).detail);
  });
  const root = element.shadowRoot!;
  const button = (value: string) => root.querySelector<HTMLButtonElement>(`[data-choice="${value}"]`)!;
  return { element, root, events, button };
}

it("renders the three host choices without preset value or automatic focus", () => {
  const { element, root, button } = request();
  expect([...root.querySelectorAll("[data-choice]")].map((node) => node.textContent))
    .toEqual(["Allow once", "Always allow", "Deny"]);
  expect(button("deny").getAttribute("aria-label")).toBe("Deny: bash");
  expect(element.value).toBeUndefined();
  expect(document.activeElement).toBe(document.body);
  expect(root.activeElement).toBeNull();
  expect(root.querySelector("pre code")?.textContent).toBe("npm test -- <all>");
  expect(root.querySelector('[role="group"]')?.getAttribute("aria-describedby")).toBe("desc");
});

it("emits one composed intent for the exact target, locks at once and never sets value itself", () => {
  const { element, root, events, button } = request();
  button("allow-once").focus();
  button("allow-once").click();
  button("deny").click();
  expect(events).toEqual([{ approvalId: "ap-1", toolCallId: "t1", value: "allow-once" }]);
  expect(element.value).toBeUndefined();
  expect(button("deny").getAttribute("aria-disabled")).toBe("true");
  expect(root.activeElement).toBe(button("allow-once"));
  expect(root.querySelector('[role="status"]')?.textContent).toBe("Waiting for the agent");
  element.value = "allow-once";
  expect(root.querySelector('[role="status"]')?.textContent).toBe("Decision: Allow once");
  expect(root.querySelector(".st-chatPermission__actions")?.classList.contains("st-chatRequest__actions")).toBe(true);
  expect(root.querySelector<HTMLElement>(".st-chatPermission__actions")?.hidden).toBe(true);
});

it("re-enables the choices after a host refusal and on a new request", () => {
  const { element, root, events, button } = request();
  button("deny").click();
  element.error = "Control was released";
  expect(root.querySelector('[role="alert"]')?.textContent).toBe("Control was released");
  expect(button("deny").hasAttribute("aria-disabled")).toBe(false);
  button("deny").click();
  button("deny").click();
  element.assign({ approvalId: "ap-2", error: undefined });
  button("allow-always").click();
  expect(events).toEqual([
    { approvalId: "ap-1", toolCallId: "t1", value: "deny" },
    { approvalId: "ap-1", toolCallId: "t1", value: "deny" },
    { approvalId: "ap-2", toolCallId: "t1", value: "allow-always" }
  ]);
});

it("never decides on Escape and ignores pending, disabled, incomplete and detached cards", () => {
  const { element, events, button } = request({ pending: true });
  button("deny").dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, composed: true }));
  button("deny").click();
  element.assign({ pending: false, disabled: true });
  expect(button("deny").disabled).toBe(true);
  button("deny").click();
  element.assign({ disabled: false, approvalId: undefined });
  button("deny").click();
  element.approvalId = "ap-3";
  const detached = button("deny");
  element.remove();
  detached.click();
  expect(events).toEqual([]);
  expect(element.value).toBeUndefined();
});

it("renders the scope and fails closed on an unparseable deadline", () => {
  const { root, events, button } = request({ scope: "Workspace: repo", expiresAt: "not a date" });
  expect(root.querySelector(".st-chatPermission__scope")?.textContent).toBe("Workspace: repo");
  expect(root.querySelector('[role="status"]')?.textContent).toBe("Request expired");
  button("deny").click();
  expect(events).toEqual([]);
});

it("releases the local lock once the host reports pending, even with the same error", () => {
  const { element, events, button } = request({ error: "Busy" });
  button("deny").click();
  element.pending = true;
  element.pending = false;
  expect(button("deny").hasAttribute("aria-disabled")).toBe(false);
  button("deny").click();
  expect(events).toHaveLength(2);
});

it("expires without a decision", () => {
  vi.useFakeTimers();
  vi.setSystemTime(1_000);
  const { root, events, button } = request({ expiresAt: 5_000 });
  expect(button("deny").hasAttribute("aria-disabled")).toBe(false);
  vi.advanceTimersByTime(4_001);
  expect(root.querySelector('[role="status"]')?.textContent).toBe("Request expired");
  button("deny").click();
  expect(events).toEqual([]);
});
