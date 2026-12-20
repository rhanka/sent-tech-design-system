// @vitest-environment jsdom
import { afterEach, beforeAll, expect, it, vi } from "vitest";
import type { ChatQuestionAction, ChatQuestionField } from "../../components-svelte/src/lib/chat-code.js";
import { CHAT_QUESTION_LABELS_FR } from "../../components-svelte/src/lib/chat-code.js";

beforeAll(async () => { await import("../dist/chat-code.js"); });
afterEach(() => { document.body.replaceChildren(); vi.useRealTimers(); });

// Opaque ids on purpose: integer-like and punctuated ids must survive unchanged and in order.
const fields: ChatQuestionField[] = [
  { fieldId: "2", type: "single-choice", prompt: "Which suite?", header: "Suite", required: true, options: [
    { optionId: "o:unit", label: "Unit" }, { optionId: "o:e2e", label: "End to end", description: "Slow" },
    { optionId: "o:always", label: "Always" }
  ] },
  { fieldId: "1", type: "text", prompt: "Other", maxLength: 5 },
  { fieldId: "f/multi", type: "multiple-choice", prompt: "Targets", minSelected: 1, maxSelected: 2, options: [
    { optionId: "a", label: "Alpha" }, { optionId: "b", label: "Beta" }, { optionId: "c", label: "Gamma" }
  ] }
];
const actions: ChatQuestionAction[] = [
  { actionId: "act-cancel", kind: "cancel", label: "Cancel" },
  { actionId: "act-ok", kind: "submit", label: "Send" }
];

function question(extra: Record<string, unknown> = {}) {
  const element = document.createElement("st-chat-question");
  element.assign({ questionId: "q1", offerRevision: "r7", isBlocking: true, fields, actions, ...extra });
  document.body.append(element);
  const events: unknown[] = [];
  const permissions: unknown[] = [];
  document.addEventListener("st-question-answer", (event) => {
    expect(event.bubbles && event.composed).toBe(true);
    events.push((event as CustomEvent).detail);
  });
  document.addEventListener("st-permission-choice", (event) => permissions.push((event as CustomEvent).detail));
  const root = element.shadowRoot!;
  const action = (id: string) => root.querySelector<HTMLButtonElement>(`[data-action-id="${id}"]`)!;
  const option = (fieldId: string, optionId: string) =>
    root.querySelector<HTMLInputElement>(`[data-field-id="${fieldId}"] input[data-option-id="${optionId}"]`)!;
  const text = (fieldId: string) =>
    root.querySelector<HTMLInputElement>(`[data-field-id="${fieldId}"] :is(input, textarea)`)!;
  const pick = (fieldId: string, optionId: string) => { option(fieldId, optionId).click(); };
  const type = (fieldId: string, value: string) => {
    text(fieldId).value = value;
    text(fieldId).dispatchEvent(new Event("input", { bubbles: true }));
  };
  const status = () => root.querySelector('[role="status"]:not([hidden])')?.textContent;
  return { element, root, events, permissions, action, option, text, pick, type, status };
}

it("renders fields, options and actions in the CLI order with no preset value and no autofocus", () => {
  const { root, option, text } = question();
  expect([...root.querySelectorAll("[data-field-id]")].map((n) => n.getAttribute("data-field-id"))).toEqual(["2", "1", "f/multi"]);
  expect([...root.querySelectorAll('[data-field-id="2"] label > span > span:first-child')].map((n) => n.textContent))
    .toEqual(["Unit", "End to end", "Always"]);
  expect([...root.querySelectorAll("[data-action-id]")].map((n) => n.textContent)).toEqual(["Cancel", "Send"]);
  expect(option("2", "o:unit").type).toBe("radio");
  expect(option("f/multi", "a").type).toBe("checkbox");
  expect(root.querySelectorAll("input:checked")).toHaveLength(0);
  expect(text("1").value).toBe("");
  expect(root.querySelector("legend")?.textContent).toContain("Suite");
  expect(root.querySelector("label[for]")?.getAttribute("for")).toBe(text("1").id);
  expect(option("2", "o:e2e").getAttribute("aria-describedby")).toBe("f0-o1");
  expect(root.querySelector("[aria-describedby='blocking']")).toBeTruthy();
  expect(document.activeElement).toBe(document.body);
  expect(root.activeElement).toBeNull();
});

it("emits one composed answer with single, free-text and multiple values keyed by the unchanged ids", () => {
  const { element, events, permissions, action, pick, type } = question();
  pick("f/multi", "c");
  pick("f/multi", "a");
  pick("2", "o:always");
  type("1", "Lint");
  action("act-ok").click();
  action("act-ok").click();
  action("act-cancel").click();
  expect(events).toEqual([{ questionId: "q1", offerRevision: "r7", actionId: "act-ok", kind: "submit", answers: [
    { fieldId: "2", type: "selection", optionIds: ["o:always"] },
    { fieldId: "1", type: "text", text: "Lint" },
    { fieldId: "f/multi", type: "selection", optionIds: ["a", "c"] }
  ] }]);
  // "Always" in a form is an ordinary answer, never a permission.
  expect(permissions).toEqual([]);
  expect(element.outcome).toBeUndefined();
});

it("omits an unanswered optional field and cancels without answers", () => {
  const first = question();
  first.pick("2", "o:unit");
  first.pick("f/multi", "b");
  first.action("act-ok").click();
  expect((first.events[0] as { answers: Array<{ fieldId: string }> }).answers.map((a) => a.fieldId)).toEqual(["2", "f/multi"]);
  document.body.replaceChildren();
  const second = question({ questionId: "q2" });
  second.pick("2", "o:unit");
  second.action("act-cancel").click();
  expect(second.events.at(-1)).toEqual({ questionId: "q2", offerRevision: "r7", actionId: "act-cancel", kind: "cancel" });
});

it("validates the constraints, focuses the first invalid field on submit and sends nothing", () => {
  const { root, events, action, option, text, pick, type } = question();
  action("act-ok").click();
  const errors = () => [...root.querySelectorAll(".st-chatQuestion__error:not([hidden])")].map((n) => n.textContent);
  expect(errors()).toEqual(["Required.", "Select at least 1."]);
  expect(root.activeElement).toBe(option("2", "o:unit"));
  expect(option("2", "o:unit").getAttribute("aria-invalid")).toBe("true");
  expect(root.querySelector('[data-field-id="2"]')?.getAttribute("aria-describedby")).toBe("f0-error");
  pick("2", "o:unit");
  type("1", "toolong");
  for (const id of ["a", "b", "c"]) pick("f/multi", id);
  expect(errors()).toEqual(["At most 5 characters.", "Select at most 2."]);
  expect(text("1").getAttribute("aria-describedby")).toBe("f1-error");
  action("act-ok").click();
  expect(root.activeElement).toBe(text("1"));
  expect(events).toEqual([]);
});

it("starts from the CLI defaults only and never submits them on its own", () => {
  const { events, action, option, text } = question({ fields: [
    { ...fields[0]!, default: "o:e2e" }, { ...fields[1]!, default: "abc" }, { ...fields[2]!, default: ["b"] }
  ] });
  expect(option("2", "o:e2e").checked).toBe(true);
  expect(option("f/multi", "b").checked).toBe(true);
  expect(text("1").value).toBe("abc");
  expect(events).toEqual([]);
  action("act-ok").click();
  expect((events[0] as { answers: unknown }).answers).toEqual([
    { fieldId: "2", type: "selection", optionIds: ["o:e2e"] },
    { fieldId: "1", type: "text", text: "abc" },
    { fieldId: "f/multi", type: "selection", optionIds: ["b"] }
  ]);
});

it.each([
  ["unsupported-field", [{ fieldId: "x", type: "date", prompt: "When?" }], actions],
  ["missing-options", [{ fieldId: "x", type: "multiple-choice", prompt: "Pick" }], actions],
  ["duplicate-id", [fields[1], fields[1]], actions],
  ["invalid-default", [{ ...fields[0], default: ["o:unit"] }], actions],
  ["no-submit", fields, [actions[0]]],
  ["unsupported-action", fields, [...actions, { actionId: "x", kind: "later", label: "Later" }]]
])("falls back read-only on %s with no input, no default and no answer", (code, badFields, badActions) => {
  const { element, root, events } = question({ fields: badFields as ChatQuestionField[], actions: badActions as ChatQuestionAction[],
    labels: CHAT_QUESTION_LABELS_FR });
  expect(root.querySelector("[data-fallback]")?.getAttribute("data-fallback")).toBe(code);
  expect(root.querySelector('[role="note"]')?.textContent).toBe(
    "Ce formulaire ne peut pas recevoir de réponse ici.Réponds sur le poste");
  expect(root.querySelectorAll("input, textarea, button, form")).toHaveLength(0);
  element.unavailableReason = "CLI non qualifiée.";
  expect(root.querySelector('[role="note"]')?.textContent).toBe("CLI non qualifiée.Réponds sur le poste");
  expect(events).toEqual([]);
});

it("locks after one intent, then shows pending, applied or uncertain from the host", () => {
  const { element, root, events, action, option, pick, status } = question();
  pick("2", "o:unit");
  pick("f/multi", "a");
  action("act-ok").focus();
  action("act-ok").click();
  expect(events).toHaveLength(1);
  expect(status()).toBe("Sending");
  expect(action("act-cancel").getAttribute("aria-disabled")).toBe("true");
  expect(root.activeElement).toBe(action("act-ok"));
  expect(option("2", "o:e2e").disabled).toBe(true);
  element.pending = true;
  expect(status()).toBe("Sending");
  element.assign({ pending: false, outcome: "applied" });
  expect(status()).toBe("Answer delivered");
  expect(root.querySelector<HTMLElement>('[role="group"][aria-label="Actions"]')?.hidden).toBe(true);
  element.outcome = "uncertain";
  expect(status()).toBe("Delivery uncertain: check the device");
  expect(option("2", "o:unit").disabled).toBe(true);
  action("act-cancel").click();
  expect(events).toHaveLength(1);
});

it("re-enables after a host refusal and restarts on a new offer revision", () => {
  const { element, root, events, action, option, pick } = question();
  action("act-cancel").click();
  element.error = "Control was released";
  expect(root.querySelector('[role="alert"]')?.textContent).toBe("Control was released");
  expect(action("act-cancel").hasAttribute("aria-disabled")).toBe(false);
  pick("2", "o:unit");
  element.assign({ offerRevision: "r8", error: undefined });
  expect(option("2", "o:unit").checked).toBe(false);
  action("act-cancel").click();
  expect(events.map((e) => (e as { offerRevision: string }).offerRevision)).toEqual(["r7", "r8"]);
});

it("never answers without questionId, when disabled, expired, detached or on Escape", () => {
  vi.useFakeTimers();
  vi.setSystemTime(1_000);
  const { element, events, action, status } = question({ questionId: undefined });
  action("act-cancel").click();
  element.assign({ questionId: "q1", disabled: true });
  expect(action("act-cancel").disabled).toBe(true);
  action("act-cancel").click();
  element.assign({ disabled: false, expiresAt: 5_000 });
  action("act-cancel").dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, composed: true }));
  vi.advanceTimersByTime(4_001);
  expect(status()).toBe("Expired");
  action("act-cancel").click();
  element.expiresAt = "not a date";
  expect(status()).toBe("Expired");
  element.assign({ expiresAt: undefined });
  const detached = action("act-cancel");
  element.remove();
  detached.click();
  expect(events).toEqual([]);
});

const withDefaults: ChatQuestionField[] = [
  { ...fields[0]!, default: "o:e2e" }, { ...fields[1]!, default: "abc" }, { ...fields[2]!, default: ["b"] }
];

it("keeps the CLI defaults when a connected element receives its properties one by one", () => {
  const element = document.createElement("st-chat-question");
  document.body.append(element);
  element.questionId = "q1";
  element.fields = withDefaults;
  element.actions = actions;
  const root = element.shadowRoot!;
  expect(root.querySelector("[data-fallback]")).toBeNull();
  expect(root.querySelector<HTMLInputElement>('[data-field-id="2"] input[data-option-id="o:e2e"]')?.checked).toBe(true);
  expect(root.querySelector<HTMLInputElement>('[data-field-id="f/multi"] input[data-option-id="b"]')?.checked).toBe(true);
  expect(root.querySelector<HTMLInputElement>('[data-field-id="1"] input')?.value).toBe("abc");
});

it("restores the CLI defaults when the host clears unavailableReason on the same offer", () => {
  const { element, option, text } = question({ fields: withDefaults, unavailableReason: "Not yet" });
  element.assign({ unavailableReason: undefined });
  expect(option("2", "o:e2e").checked).toBe(true);
  expect(option("f/multi", "b").checked).toBe(true);
  expect(text("1").value).toBe("abc");
});

it.each([
  ["unsupported-field", [{ ...fields[1], prompt: " " }]],
  ["invalid-constraints", [{ ...fields[1], maxSelected: 1 }]],
  ["invalid-constraints", [{ ...fields[2], minLength: 1 }]]
])("falls back on %s for a blank prompt or a constraint of the other field type", (code, badFields) => {
  const { root } = question({ fields: badFields as ChatQuestionField[] });
  expect(root.querySelector("[data-fallback]")?.getAttribute("data-fallback")).toBe(code);
});

it("treats null options on a text field as absent and renders a multiline textarea", () => {
  const { root, events, action, text, type } = question({ fields: [
    { fieldId: "t", type: "text", prompt: "Why?", multiline: true, minLength: 3, options: null }
  ] as unknown as ChatQuestionField[] });
  expect(root.querySelector("[data-fallback]")).toBeNull();
  expect(text("t").tagName).toBe("TEXTAREA");
  type("t", "ab");
  action("act-ok").click();
  expect(root.querySelector(".st-chatQuestion__error:not([hidden])")?.textContent).toBe("At least 3 characters.");
  expect(events).toEqual([]);
  type("t", "abc");
  action("act-ok").click();
  expect((events[0] as { answers: unknown }).answers).toEqual([{ fieldId: "t", type: "text", text: "abc" }]);
});

it.each(["decline", "skip"] as const)("emits %s without answers", (kind) => {
  const { events, action, pick } = question({ actions: [...actions, { actionId: `act-${kind}`, kind, label: kind }] });
  pick("2", "o:unit");
  action(`act-${kind}`).click();
  expect(events).toEqual([{ questionId: "q1", offerRevision: "r7", actionId: `act-${kind}`, kind }]);
});

it("exposes the same data-* hooks and aria-busy as the Svelte component", () => {
  const { element, root, action, pick } = question();
  const card = root.querySelector(".st-chatQuestion")!;
  const bar = root.querySelector('[role="group"][aria-label="Actions"]')!;
  expect([card.getAttribute("data-question-id"), card.getAttribute("data-blocking"), card.hasAttribute("data-outcome")])
    .toEqual(["q1", "true", false]);
  expect(root.querySelector('[data-field-id="2"]')?.getAttribute("data-field-type")).toBe("single-choice");
  expect(root.querySelector('[data-field-id="1"]')?.hasAttribute("data-field-type")).toBe(false);
  expect(action("act-cancel").dataset.actionKind).toBe("cancel");
  expect(bar.getAttribute("aria-busy")).toBe("false");
  pick("2", "o:unit");
  action("act-cancel").click();
  expect(bar.getAttribute("aria-busy")).toBe("true");
  element.outcome = "applied";
  expect(card.getAttribute("data-outcome")).toBe("applied");
});
