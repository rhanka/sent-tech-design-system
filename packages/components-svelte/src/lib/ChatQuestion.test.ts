import { fireEvent, render, waitFor } from "@testing-library/svelte";
import { describe, expect, it, vi } from "vitest";
import ChatQuestion from "./ChatQuestion.svelte";
import type { ChatQuestionAction, ChatQuestionField } from "./chat-code.js";

// Opaque ids on purpose: integer-like and punctuated ids must survive unchanged and in order.
const fields: ChatQuestionField[] = [
  {
    fieldId: "2", type: "single-choice", prompt: "Which suite?", header: "Suite", required: true,
    options: [
      { optionId: "o:unit", label: "Unit" },
      { optionId: "o:e2e", label: "End to end", description: "Slow" },
      { optionId: "o:always", label: "Always" }
    ]
  },
  { fieldId: "1", type: "text", prompt: "Other", maxLength: 5 },
  {
    fieldId: "f/multi", type: "multiple-choice", prompt: "Targets", minSelected: 1, maxSelected: 2,
    options: [
      { optionId: "a", label: "Alpha" },
      { optionId: "b", label: "Beta" },
      { optionId: "c", label: "Gamma" }
    ]
  }
];
const actions: ChatQuestionAction[] = [
  { actionId: "act-cancel", kind: "cancel", label: "Cancel" },
  { actionId: "act-ok", kind: "submit", label: "Send" }
];

function setup(extra: Record<string, unknown> = {}) {
  const onanswer = vi.fn();
  const result = render(ChatQuestion, {
    props: { questionId: "q1", offerRevision: "r7", isBlocking: true, fields, actions, onanswer, ...extra }
  });
  const { container } = result;
  const action = (id: string) => container.querySelector<HTMLButtonElement>(`[data-action-id="${id}"]`)!;
  const option = (fieldId: string, optionId: string) =>
    container.querySelector<HTMLInputElement>(`[data-field-id="${fieldId}"] [data-option-id="${optionId}"] input`)!;
  const textInput = (fieldId: string) =>
    container.querySelector<HTMLInputElement>(`[data-field-id="${fieldId}"] input, [data-field-id="${fieldId}"] textarea`)!;
  return { ...result, onanswer, action, option, textInput };
}

describe("ChatQuestion", () => {
  it("marks a recommendation in words without selecting it, then resolves a stored answer by id", async () => {
    const single = { ...fields[0], options: [{ optionId: "a", label: "Alpha", recommended: true }] };
    const { container, option, rerender } = setup({ fields: [single], compact: true, locale: "fr" });
    expect(option("2", "a").checked).toBe(false);
    expect(container.textContent).toContain("Alpha (Recommandé)");
    const answers = [{ fieldId: "2", type: "selection" as const, optionIds: ["a"] }];
    await rerender({ outcome: "uncertain", answers });
    expect(container.querySelector("summary")).toBeNull();
    await rerender({ outcome: "applied" });
    expect(container.querySelector("summary")?.textContent).toContain("Alpha · Réponse transmise");
    expect(container.querySelector("details")?.open).toBe(false);
    expect(container.querySelector("dd")?.textContent).toBe("Alpha");
    expect(container.querySelector("form")).toBeNull();
  });

  it("keeps keyboard focus on the answer when the compact form folds", async () => {
    const { container, action, rerender } = setup({ compact: true });
    action("act-ok").focus();
    expect(document.activeElement).toBe(action("act-ok"));
    await rerender({ outcome: "applied", answers: [{ fieldId: "2", type: "selection", optionIds: ["o:unit"] }] });
    await waitFor(() => expect(document.activeElement).toBe(container.querySelector("summary")));
  });

  it("renders the fields and options in the CLI order with no preset value and no autofocus", () => {
    const { container, getByText, option, textInput } = setup();
    expect([...container.querySelectorAll("[data-field-id]")].map((n) => n.getAttribute("data-field-id")))
      .toEqual(["2", "1", "f/multi"]);
    expect([...container.querySelectorAll('[data-field-id="2"] [data-option-id] .st-chatQuestion__stack > span:first-child')].map((n) => n.textContent))
      .toEqual(["Unit", "End to end", "Always"]);
    expect(option("2", "o:e2e").getAttribute("aria-describedby")).toMatch(/-o1$/);
    expect([...container.querySelectorAll("[data-action-id]")].map((n) => n.getAttribute("data-action-id")))
      .toEqual(["act-cancel", "act-ok"]);
    expect(option("2", "o:unit").type).toBe("radio");
    expect(option("f/multi", "a").type).toBe("checkbox");
    expect(container.querySelectorAll("input:checked")).toHaveLength(0);
    expect(textInput("1").value).toBe("");
    expect(document.activeElement).toBe(document.body);
    expect(getByText("The agent is waiting")).toBeTruthy();
    expect(container.querySelector("legend")?.textContent).toContain("Suite");
    expect(container.querySelector("fieldset")?.tagName).toBe("FIELDSET");
  });

  it("submits single choice, free text and multiple choice keyed by the unchanged ids, in form order", async () => {
    const { onanswer, action, option, textInput } = setup();
    await fireEvent.click(option("f/multi", "c"));
    await fireEvent.click(option("f/multi", "a"));
    await fireEvent.click(option("2", "o:always"));
    await fireEvent.input(textInput("1"), { target: { value: "Lint" } });
    await fireEvent.click(action("act-ok"));
    await fireEvent.click(action("act-ok"));
    expect(onanswer).toHaveBeenCalledTimes(1);
    expect(onanswer).toHaveBeenCalledWith({
      questionId: "q1", offerRevision: "r7", actionId: "act-ok", kind: "submit",
      answers: [
        { fieldId: "2", type: "selection", optionIds: ["o:always"] },
        { fieldId: "1", type: "text", text: "Lint" },
        // Native option order, not click order.
        { fieldId: "f/multi", type: "selection", optionIds: ["a", "c"] }
      ]
    });
  });

  it("omits an unanswered optional field instead of sending an empty answer", async () => {
    const { onanswer, action, option } = setup();
    await fireEvent.click(option("2", "o:unit"));
    await fireEvent.click(option("f/multi", "b"));
    await fireEvent.click(action("act-ok"));
    expect(onanswer.mock.calls[0][0].answers.map((a: { fieldId: string }) => a.fieldId)).toEqual(["2", "f/multi"]);
  });

  it("cancels with the cancel action and no answers", async () => {
    const { onanswer, action, option } = setup();
    await fireEvent.click(option("2", "o:unit"));
    await fireEvent.click(action("act-cancel"));
    expect(onanswer).toHaveBeenCalledWith({ questionId: "q1", offerRevision: "r7", actionId: "act-cancel", kind: "cancel" });
    expect(onanswer.mock.calls[0][0]).not.toHaveProperty("answers");
  });

  it("shows constraint validation, focuses the first invalid field on submit and sends nothing", async () => {
    const { container, onanswer, action, option, textInput } = setup();
    await fireEvent.click(action("act-ok"));
    expect(onanswer).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(option("2", "o:unit"));
    const errors = () => [...container.querySelectorAll(".st-chatQuestion__error")].map((n) => n.textContent);
    expect(errors()).toEqual(["Required.", "Select at least 1."]);
    expect(option("2", "o:unit").getAttribute("aria-invalid")).toBe("true");
    await fireEvent.click(option("2", "o:unit"));
    await fireEvent.input(textInput("1"), { target: { value: "toolong" } });
    for (const id of ["a", "b", "c"]) await fireEvent.click(option("f/multi", id));
    expect(errors()).toEqual(["At most 5 characters.", "Select at most 2."]);
    expect(textInput("1").getAttribute("aria-describedby")).toContain("error");
    await fireEvent.click(action("act-ok"));
    expect(onanswer).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(textInput("1"));
  });

  it("starts from the CLI defaults only and submits them only on explicit submit", async () => {
    const withDefaults: ChatQuestionField[] = [
      { ...fields[0], default: "o:e2e" },
      { ...fields[1], default: "abc" },
      { ...fields[2], default: ["b"] }
    ];
    const { onanswer, action, option, textInput } = setup({ fields: withDefaults });
    expect(option("2", "o:e2e").checked).toBe(true);
    expect(option("f/multi", "b").checked).toBe(true);
    expect(textInput("1").value).toBe("abc");
    expect(onanswer).not.toHaveBeenCalled();
    await fireEvent.click(action("act-ok"));
    expect(onanswer.mock.calls[0][0].answers).toEqual([
      { fieldId: "2", type: "selection", optionIds: ["o:e2e"] },
      { fieldId: "1", type: "text", text: "abc" },
      { fieldId: "f/multi", type: "selection", optionIds: ["b"] }
    ]);
  });

  const U = "Ce formulaire ne peut pas recevoir de réponse ici.";
  const I = U;
  it.each([
    ["unsupported-field", [{ fieldId: "x", type: "date", prompt: "When?" }], actions, U],
    ["missing-options", [{ fieldId: "x", type: "single-choice", prompt: "Pick", options: [] }], actions, U],
    ["duplicate-id", [fields[1], { ...fields[1] }], actions, I],
    ["missing-id", [{ ...fields[0], options: [{ optionId: "", label: "A" }] }], actions, I],
    ["invalid-default", [{ ...fields[0], default: "nope" }], actions, I],
    ["invalid-default", [{ ...fields[0], default: ["o:unit"] }], actions, I],
    ["invalid-default", [{ ...fields[2], default: "a" }], actions, I],
    ["invalid-constraints", [{ ...fields[2], minSelected: 3, maxSelected: 2 }], actions, I],
    ["invalid-constraints", [{ ...fields[1], minLength: 4, maxLength: 2 }], actions, I],
    ["no-submit", fields, [actions[0]], U],
    ["no-submit", fields, [...actions, { actionId: "ok2", kind: "submit", label: "Send" }], U],
    ["unsupported-action", fields, [...actions, { actionId: "x", kind: "later", label: "Later" }], U],
    ["duplicate-id", fields, [...actions, { ...actions[0] }], I],
    ["no-fields", [], actions, I]
  ])("falls back read-only on %s, with no input and no default", (code, badFields, badActions, reason) => {
    const { container, getByText, onanswer } = setup({ fields: badFields, actions: badActions, locale: "fr" });
    expect(container.querySelector("[data-fallback]")?.getAttribute("data-fallback")).toBe(code);
    expect(getByText(reason)).toBeTruthy();
    expect(getByText("Réponds sur le poste")).toBeTruthy();
    expect(container.querySelectorAll("input, textarea, button, select, form")).toHaveLength(0);
    expect(container.querySelector('[role="note"]')).toBeTruthy();
    expect(onanswer).not.toHaveBeenCalled();
  });

  it("falls back on a host reason in English by default", () => {
    const { container, getByText } = setup({ unavailableReason: "This CLI is not qualified." });
    expect(getByText("This CLI is not qualified.")).toBeTruthy();
    expect(getByText("Answer on the device")).toBeTruthy();
    expect(container.querySelector('[data-fallback="unavailable"]')).toBeTruthy();
    expect(container.querySelectorAll("input, button")).toHaveLength(0);
  });

  it("locks after one intent, then shows pending, applied or uncertain from the host", async () => {
    const { container, onanswer, action, option, rerender } = setup();
    await fireEvent.click(option("2", "o:unit"));
    await fireEvent.click(option("f/multi", "a"));
    await fireEvent.click(action("act-ok"));
    await fireEvent.click(action("act-cancel"));
    expect(onanswer).toHaveBeenCalledTimes(1);
    const status = () => container.querySelector('[role="status"]')?.textContent;
    expect(status()).toBe("Sending");
    expect(action("act-cancel").getAttribute("aria-disabled")).toBe("true");
    expect(option("2", "o:e2e").disabled).toBe(true);
    await rerender({ pending: true });
    expect(status()).toBe("Sending");
    await rerender({ pending: false, outcome: "applied" });
    expect(status()).toBe("Answer delivered");
    expect(container.querySelector('.st-chatQuestion__row[role="group"]')).toBeNull();
    await rerender({ outcome: "uncertain" });
    expect(status()).toBe("Delivery uncertain: check the device");
    expect(option("2", "o:unit").disabled).toBe(true);
  });

  it("re-enables the form after a host refusal and resets on a new offer revision", async () => {
    const { container, onanswer, action, option, rerender } = setup();
    await fireEvent.click(action("act-cancel"));
    await rerender({ error: "Control was released" });
    expect(container.querySelector('[role="alert"]')?.textContent).toBe("Control was released");
    expect(action("act-cancel").hasAttribute("aria-disabled")).toBe(false);
    await fireEvent.click(option("2", "o:unit"));
    await rerender({ offerRevision: "r8", error: undefined });
    expect(option("2", "o:unit").checked).toBe(false);
    await fireEvent.click(action("act-cancel"));
    expect(onanswer.mock.calls.map((c) => c[0].offerRevision)).toEqual(["r7", "r8"]);
  });

  it("never answers without questionId, when disabled, expired or on Escape", async () => {
    const { onanswer, action, rerender, container } = setup({ questionId: undefined });
    await fireEvent.click(action("act-cancel"));
    await rerender({ questionId: "q1", disabled: true });
    await fireEvent.click(action("act-cancel"));
    await rerender({ disabled: false, expiresAt: "not a date" });
    expect(container.querySelector('[role="status"]')?.textContent).toBe("Expired");
    await fireEvent.click(action("act-cancel"));
    await rerender({ expiresAt: undefined });
    await fireEvent.keyDown(action("act-cancel"), { key: "Escape" });
    expect(onanswer).not.toHaveBeenCalled();
  });

  it("treats an Always option as an ordinary answer", async () => {
    const { onanswer, action, option } = setup();
    await fireEvent.click(option("2", "o:always"));
    await fireEvent.click(option("f/multi", "a"));
    await fireEvent.click(action("act-ok"));
    expect(onanswer.mock.calls[0][0]).toMatchObject({ kind: "submit", answers: [{ fieldId: "2", optionIds: ["o:always"] }, expect.anything()] });
  });
});

describe("ChatQuestion text fields", () => {
  it("renders a multiline field as a labelled textarea and submits its text", async () => {
    const onanswer = vi.fn();
    const { container, getByLabelText } = render(ChatQuestion, { props: {
      questionId: "q", fields: [{ fieldId: "t", type: "text", prompt: "Why?", multiline: true, required: true, default: "ab" }],
      actions: [{ actionId: "s", kind: "submit", label: "Send" }], onanswer
    } });
    const area = getByLabelText(/Why\?/) as HTMLTextAreaElement;
    expect(area.tagName).toBe("TEXTAREA");
    expect(area.value).toBe("ab");
    expect(area.required).toBe(true);
    await fireEvent.input(area, { target: { value: "abc" } });
    await fireEvent.submit(container.querySelector("form")!);
    expect(onanswer).toHaveBeenCalledWith({ questionId: "q", actionId: "s", kind: "submit",
      answers: [{ fieldId: "t", type: "text", text: "abc" }] });
  });
});

describe("ChatQuestion review round 3", () => {
  const withDefaults: ChatQuestionField[] = [
    { ...fields[0], default: "o:e2e" },
    { ...fields[1], default: "abc" },
    { ...fields[2], default: ["b"] }
  ];

  it("restores the CLI defaults when leaving the fallback on the same offer", async () => {
    const { option, textInput, rerender } = setup({ fields: withDefaults, unavailableReason: "Not yet" });
    await rerender({ unavailableReason: undefined });
    expect(option("2", "o:e2e").checked).toBe(true);
    expect(option("f/multi", "b").checked).toBe(true);
    expect(textInput("1").value).toBe("abc");
  });

  it.each([
    ["unsupported-field", [{ ...fields[1], prompt: "   " }]],
    ["invalid-constraints", [{ ...fields[1], minSelected: 1 }]],
    ["invalid-constraints", [{ ...fields[2], maxLength: 4 }]],
    ["invalid-constraints", [{ ...fields[0], minLength: 1 }]]
  ])("falls back on %s for a blank prompt or a constraint of the other field type", (code, badFields) => {
    const { container } = setup({ fields: badFields });
    expect(container.querySelector("[data-fallback]")?.getAttribute("data-fallback")).toBe(code);
  });

  it("treats null options on a text field as absent", () => {
    const { container, textInput } = setup({
      fields: [{ fieldId: "t", type: "text", prompt: "Why?", options: null } as unknown as ChatQuestionField]
    });
    expect(container.querySelector("[data-fallback]")).toBeNull();
    expect(textInput("t")).toBeTruthy();
  });

  it.each(["decline", "skip"] as const)("emits %s without answers", async (kind) => {
    const { onanswer, action, option } = setup({ actions: [...actions, { actionId: `act-${kind}`, kind, label: kind }] });
    await fireEvent.click(option("2", "o:unit"));
    expect(action(`act-${kind}`).dataset.actionKind).toBe(kind);
    await fireEvent.click(action(`act-${kind}`));
    expect(onanswer).toHaveBeenCalledWith({ questionId: "q1", offerRevision: "r7", actionId: `act-${kind}`, kind });
  });

  it("validates minLength on a text field", async () => {
    const { container, onanswer, action, textInput } = setup({
      fields: [{ fieldId: "t", type: "text", prompt: "Name", minLength: 3 }]
    });
    await fireEvent.input(textInput("t"), { target: { value: "ab" } });
    await fireEvent.click(action("act-ok"));
    expect(onanswer).not.toHaveBeenCalled();
    expect(container.querySelector(".st-chatQuestion__error")?.textContent).toBe("At least 3 characters.");
    await fireEvent.input(textInput("t"), { target: { value: "abc" } });
    await fireEvent.click(action("act-ok"));
    expect(onanswer.mock.calls[0][0].answers).toEqual([{ fieldId: "t", type: "text", text: "abc" }]);
  });

  it("expires when the timer reaches expiresAt and then refuses to answer", async () => {
    vi.useFakeTimers();
    try {
      vi.setSystemTime(1_000);
      const { container, onanswer, action } = setup({ expiresAt: 5_000 });
      expect(container.querySelector('[role="status"]')).toBeNull();
      expect(action("act-cancel").disabled).toBe(false);
      await vi.advanceTimersByTimeAsync(4_001);
      expect(container.querySelector('[role="status"]')?.textContent).toBe("Expired");
      expect(action("act-cancel").disabled).toBe(true);
      await fireEvent.click(action("act-cancel"));
      expect(onanswer).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });
});
