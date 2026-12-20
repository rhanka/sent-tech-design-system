import { fireEvent, render } from "@testing-library/svelte";
import { tick } from "svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import ChatPermissionRequest from "./ChatPermissionRequest.svelte";
import {
  analyzePermissionRequest, PERMISSION_LABELS_FR, type ChatPermissionChoice
} from "./chat-code.js";

// Gemini ACP exec, in native order: session, future sessions, once, reject.
const gemini: ChatPermissionChoice[] = [
  { choiceId: "c1", label: "Autoriser pour cette session", effect: "allow", lifetime: "session",
    scope: "Cette commande", subjects: ["git status"], destination: "Mémoire de session", account: "repo sentropic" },
  { choiceId: "c2", label: "Autoriser pour les prochaines sessions", effect: "allow", lifetime: "persistent",
    subjects: ["git *"], destination: "~/.gemini/policies/auto-saved.toml",
    affects: "Résout aussi 1 demande en attente" },
  { choiceId: "c3", label: "Autoriser une fois", effect: "allow", lifetime: "once" },
  { choiceId: "c4", label: "Refuser", effect: "deny", lifetime: "once" }
];

// Codex humanCommand: accept, decline (continue), cancel (interrupts the turn).
const codex: ChatPermissionChoice[] = [
  { choiceId: "k-accept", label: "Autoriser une fois", effect: "allow", lifetime: "once" },
  { choiceId: "k-decline", label: "Refuser et continuer", effect: "deny", lifetime: "once" },
  { choiceId: "k-cancel", label: "Refuser et interrompre le tour", effect: "interrupt", lifetime: "once" }
];

const base = {
  toolName: "run_shell_command", toolCallId: "t1", approvalId: "ap-1", detail: "git status",
  device: "atelier-01", session: "gemini · sentropic", offerRevision: "rev-1"
};

const buttons = (container: HTMLElement) =>
  Array.from(container.querySelectorAll<HTMLButtonElement>(".st-chatPermission__actions button"));
const labelsOf = (container: HTMLElement) => buttons(container).map((b) => b.textContent?.trim());

afterEach(() => vi.useRealTimers());

describe("ChatPermissionRequest · CLI-faithful choices", () => {
  it("keeps the CLI order, count, labels and effects (4 Gemini choices)", () => {
    const { container } = render(ChatPermissionRequest, { props: { ...base, choices: gemini, onchoose: vi.fn() } });
    expect(labelsOf(container)).toEqual([
      "Autoriser pour cette session", "Autoriser pour les prochaines sessions", "Autoriser une fois", "Refuser"
    ]);
    expect(buttons(container).map((b) => b.dataset.choice)).toEqual(["c1", "c2", "c3", "c4"]);
    expect(buttons(container).map((b) => b.dataset.lifetime)).toEqual(["session", "persistent", "once", "once"]);
  });

  it("keeps 3 Codex choices, including the one that interrupts the turn, and emits the id unchanged", async () => {
    const onchoose = vi.fn();
    const { container } = render(ChatPermissionRequest, { props: { ...base, choices: codex, onchoose } });
    expect(labelsOf(container)).toEqual(["Autoriser une fois", "Refuser et continuer", "Refuser et interrompre le tour"]);
    expect(buttons(container)[2].dataset.effect).toBe("interrupt");
    await fireEvent.click(buttons(container)[2]);
    expect(onchoose).toHaveBeenCalledTimes(1);
    expect(onchoose.mock.calls[0][0]).toBe("k-cancel");
    expect(onchoose.mock.calls[0][2]).toEqual({
      approvalId: "ap-1", toolCallId: "t1", value: "k-cancel", choiceId: "k-cancel", offerRevision: "rev-1"
    });
  });

  it("renders two choices as two buttons", () => {
    const { container } = render(ChatPermissionRequest, {
      props: { ...base, choices: [gemini[2], gemini[3]], onchoose: vi.fn() }
    });
    expect(labelsOf(container)).toEqual(["Autoriser une fois", "Refuser"]);
  });

  it("always displays the CLI label, even for an id the DS label table knows", () => {
    const { container } = render(ChatPermissionRequest, {
      props: {
        ...base, onchoose: vi.fn(),
        choices: [
          { choiceId: "allow-once", label: "Approve", effect: "allow", lifetime: "once" },
          { choiceId: "deny", label: "Reject", effect: "deny", lifetime: "once" }
        ]
      }
    });
    expect(labelsOf(container)).toEqual(["Approve", "Reject"]);
  });

  it("uses the DS table only when the label is missing, in the requested language", () => {
    const choices: ChatPermissionChoice[] = [
      { choiceId: "x1", effect: "allow", lifetime: "once" },
      { choiceId: "x2", label: "", effect: "interrupt", lifetime: "once" }
    ];
    const { container } = render(ChatPermissionRequest, {
      props: { ...base, choices, labels: PERMISSION_LABELS_FR, onchoose: vi.fn() }
    });
    expect(labelsOf(container)).toEqual(["Autoriser une fois", "Refuser et interrompre le tour"]);
  });
});

describe("ChatPermissionRequest · terms review", () => {
  it("opens the review on the first press of a reusable choice and emits only on confirm", async () => {
    const onchoose = vi.fn();
    const onreview = vi.fn();
    const { container } = render(ChatPermissionRequest, {
      props: { ...base, choices: gemini, onchoose, onreview, labels: PERMISSION_LABELS_FR }
    });
    await fireEvent.click(buttons(container)[1]);
    await tick();
    expect(onchoose).not.toHaveBeenCalled();
    expect(onreview).toHaveBeenCalledWith({
      approvalId: "ap-1", toolCallId: "t1", choiceId: "c2", offerRevision: "rev-1", open: true
    });
    const review = container.querySelector<HTMLElement>(".st-chatPermission__review")!;
    expect(review).toBeTruthy();
    expect(document.activeElement).toBe(review.querySelector(".st-chatPermission__reviewTitle"));
    const terms = Object.fromEntries(Array.from(review.querySelectorAll("dl > div"))
      .map((row) => [row.querySelector("dt")?.textContent, row.querySelector("dd")?.textContent?.trim()]));
    expect(terms).toEqual({
      "Poste": "atelier-01",
      "Session": "gemini · sentropic",
      "Opération": "run_shell_command",
      "Couvre": "git *",
      "Compte ou espace": "Non communiqué",
      "Destination de la règle": "~/.gemini/policies/auto-saved.toml",
      "Durée": "Prochaines sessions",
      "Autres demandes en attente": "Résout aussi 1 demande en attente"
    });
    // Choice buttons are gone during the review: no second answer path.
    expect(container.querySelector("[data-choice='c3']")).toBeNull();
    await fireEvent.click(review.querySelector<HTMLButtonElement>("[data-review='confirm']")!);
    expect(onchoose).toHaveBeenCalledTimes(1);
    expect(onchoose.mock.calls[0][2]).toEqual({
      approvalId: "ap-1", toolCallId: "t1", value: "c2", choiceId: "c2", offerRevision: "rev-1", reviewed: true
    });
    expect(container.querySelector(".st-chatPermission__review")).toBeNull();
    expect(onreview).toHaveBeenCalledTimes(1);
  });

  it("treats a session grant as reusable too", async () => {
    const onchoose = vi.fn();
    const { container } = render(ChatPermissionRequest, { props: { ...base, choices: gemini, onchoose } });
    await fireEvent.click(buttons(container)[0]);
    expect(onchoose).not.toHaveBeenCalled();
    expect(container.querySelector(".st-chatPermission__termScope")?.textContent).toBe("Cette commande");
  });

  it("keeps a once choice direct", async () => {
    const onchoose = vi.fn();
    const { container } = render(ChatPermissionRequest, { props: { ...base, choices: gemini, onchoose } });
    await fireEvent.click(buttons(container)[2]);
    expect(onchoose).toHaveBeenCalledTimes(1);
    expect(onchoose.mock.calls[0][2].reviewed).toBeUndefined();
    expect(container.querySelector(".st-chatPermission__review")).toBeNull();
  });

  it("Back cancels without answering, restores focus and re-enables the choices", async () => {
    const onchoose = vi.fn();
    const onreview = vi.fn();
    const { container } = render(ChatPermissionRequest, { props: { ...base, choices: gemini, onchoose, onreview } });
    await fireEvent.click(buttons(container)[1]);
    await fireEvent.click(container.querySelector<HTMLButtonElement>("[data-review='back']")!);
    await tick();
    await tick();
    expect(onchoose).not.toHaveBeenCalled();
    expect(onreview).toHaveBeenLastCalledWith(expect.objectContaining({ open: false, reason: "back", choiceId: "c2" }));
    expect(document.activeElement).toBe(container.querySelector("[data-choice='c2']"));
    expect(buttons(container).every((b) => !b.disabled)).toBe(true);
    await fireEvent.click(buttons(container)[2]);
    expect(onchoose).toHaveBeenCalledTimes(1);
  });

  it("Escape cancels without answering and does not bubble", async () => {
    const onchoose = vi.fn();
    const onreview = vi.fn();
    const { container } = render(ChatPermissionRequest, { props: { ...base, choices: gemini, onchoose, onreview } });
    await fireEvent.click(buttons(container)[1]);
    await tick();
    const outer = vi.fn();
    container.addEventListener("keydown", outer);
    await fireEvent.keyDown(document.activeElement!, { key: "Escape" });
    expect(outer).not.toHaveBeenCalled();
    expect(onchoose).not.toHaveBeenCalled();
    expect(onreview).toHaveBeenLastCalledWith(expect.objectContaining({ open: false, reason: "escape" }));
    expect(container.querySelector(".st-chatPermission__review")).toBeNull();
  });

  it("expiry closes the review without answering", async () => {
    vi.useFakeTimers();
    const onchoose = vi.fn();
    const onreview = vi.fn();
    const { container } = render(ChatPermissionRequest, {
      props: { ...base, choices: gemini, onchoose, onreview, expiresAt: Date.now() + 1000 }
    });
    await fireEvent.click(buttons(container)[1]);
    await vi.advanceTimersByTimeAsync(1001);
    expect(container.querySelector(".st-chatPermission__review")).toBeNull();
    expect(onreview).toHaveBeenLastCalledWith(expect.objectContaining({ open: false, reason: "expired" }));
    expect(onchoose).not.toHaveBeenCalled();
    expect(buttons(container).every((b) => b.disabled)).toBe(true);
  });

  it("a confirm after the deadline sends nothing", async () => {
    vi.useFakeTimers();
    const onchoose = vi.fn();
    const { container } = render(ChatPermissionRequest, {
      props: { ...base, choices: gemini, onchoose, expiresAt: Date.now() + 1000 }
    });
    await fireEvent.click(buttons(container)[1]);
    vi.setSystemTime(Date.now() + 2000);
    container.querySelector<HTMLButtonElement>("[data-review='confirm']")!.click();
    expect(onchoose).not.toHaveBeenCalled();
  });

  it("loss of control or a new offer revision closes the review without answering", async () => {
    const onchoose = vi.fn();
    const onreview = vi.fn();
    const { container, rerender } = render(ChatPermissionRequest, {
      props: { ...base, choices: gemini, onchoose, onreview }
    });
    await fireEvent.click(buttons(container)[1]);
    await rerender({ disabled: true });
    expect(container.querySelector(".st-chatPermission__review")).toBeNull();
    expect(onreview).toHaveBeenLastCalledWith(expect.objectContaining({ open: false, reason: "control" }));
    await rerender({ disabled: false });
    await fireEvent.click(buttons(container)[1]);
    await rerender({ offerRevision: "rev-2" });
    expect(container.querySelector(".st-chatPermission__review")).toBeNull();
    expect(onreview).toHaveBeenLastCalledWith(expect.objectContaining({ open: false, reason: "changed" }));
    expect(onchoose).not.toHaveBeenCalled();
  });
});

describe("ChatPermissionRequest · review focus, card changes and blank terms", () => {
  it.each([
    ["a resolution", { value: "c3" }],
    ["a terminal outcome", { outcome: "uncertain" }],
    ["a host fallback", { fallbackReason: "Capacité non négociée" }]
  ])("restores focus to the title when %s unmounts a focused review", async (_name, change) => {
    const onreview = vi.fn();
    const { container, rerender } = render(ChatPermissionRequest, {
      props: { ...base, choices: gemini, onchoose: vi.fn(), onreview }
    });
    await fireEvent.click(buttons(container)[1]);
    container.querySelector<HTMLButtonElement>("[data-review='confirm']")!.focus();
    await rerender(change as never);
    await tick();
    await tick();
    expect(container.querySelector(".st-chatPermission__review")).toBeNull();
    expect(onreview).toHaveBeenLastCalledWith(expect.objectContaining({ open: false }));
    expect(document.activeElement).toBe(container.querySelector(".st-chatPermission__title"));
  });

  it("controlled = false closes the review without answering", async () => {
    const onchoose = vi.fn();
    const onreview = vi.fn();
    const { container, rerender } = render(ChatPermissionRequest, {
      props: { ...base, choices: gemini, onchoose, onreview }
    });
    await fireEvent.click(buttons(container)[1]);
    await rerender({ controlled: false });
    expect(container.querySelector(".st-chatPermission__review")).toBeNull();
    expect(onreview).toHaveBeenLastCalledWith(expect.objectContaining({ open: false, reason: "control" }));
    expect(onchoose).not.toHaveBeenCalled();
  });

  it.each([
    ["device", { device: "atelier-02" }], ["session", { session: "autre" }], ["operation", { operation: "Écrire" }],
    ["target", { target: "/tmp/x" }], ["detail", { detail: "git push" }]
  ])("without offerRevision, a %s change closes the review with reason changed", async (_name, change) => {
    const onchoose = vi.fn();
    const onreview = vi.fn();
    const { container, rerender } = render(ChatPermissionRequest, {
      props: { ...base, offerRevision: undefined, choices: gemini, onchoose, onreview }
    });
    await fireEvent.click(buttons(container)[1]);
    await rerender(change as never);
    expect(container.querySelector(".st-chatPermission__review")).toBeNull();
    expect(onreview).toHaveBeenLastCalledWith(expect.objectContaining({ open: false, reason: "changed" }));
    expect(onchoose).not.toHaveBeenCalled();
  });

  it("with an offerRevision, a card term change keeps the review open", async () => {
    const { container, rerender } = render(ChatPermissionRequest, {
      props: { ...base, choices: gemini, onchoose: vi.fn() }
    });
    await fireEvent.click(buttons(container)[1]);
    await rerender({ session: "autre" });
    expect(container.querySelector(".st-chatPermission__review")).not.toBeNull();
  });

  it("shows « Non communiqué » for blank optional review terms", async () => {
    const { container } = render(ChatPermissionRequest, {
      props: { ...base, session: "  ", labels: PERMISSION_LABELS_FR, onchoose: vi.fn(),
        choices: [{ ...gemini[0], account: "", affects: " " }, gemini[3]] }
    });
    await fireEvent.click(buttons(container)[0]);
    const term = (name: string) => Array.from(container.querySelectorAll(".st-chatPermission__terms > div"))
      .find((row) => row.querySelector("dt")?.textContent === name)?.querySelector("dd")?.textContent;
    expect(term(PERMISSION_LABELS_FR.session!)).toBe(PERMISSION_LABELS_FR.notReported);
    expect(term(PERMISSION_LABELS_FR.account!)).toBe(PERMISSION_LABELS_FR.notReported);
    expect(term(PERMISSION_LABELS_FR.affects!)).toBe(PERMISSION_LABELS_FR.notReported);
  });
});

describe("ChatPermissionRequest · whole-request fallback", () => {
  const fallbackOf = (container: HTMLElement) => container.querySelector<HTMLElement>(".st-chatPermission__fallback");

  it.each([
    ["an empty list", { choices: [] }, "no-choices"],
    ["a missing list", { choices: undefined }, "no-choices"],
    ["an unsupported effect", { choices: [...codex.slice(0, 2), { choiceId: "z", label: "Z", effect: "sandbox" }] }, "invalid-choice"],
    ["a duplicate id", { choices: [codex[0], { ...codex[1], choiceId: "k-accept" }] }, "invalid-choice"],
    ["a string mixed into a structured list", { choices: [codex[0], "deny"] }, "invalid-choice"],
    ["a missing detail", { choices: codex, detail: undefined }, "missing-detail"],
    ["a reusable choice without subjects", { choices: [{ ...gemini[0], subjects: [] }, gemini[3]] }, "missing-scope"],
    ["a reusable choice without destination", { choices: [{ ...gemini[1], destination: undefined }, gemini[3]] }, "missing-scope"],
    ["a reusable choice without device", { choices: gemini, device: undefined }, "missing-scope"],
    ["no approval id", { choices: codex, approvalId: undefined }, "no-responder"],
    ["a host reason", { choices: codex, fallbackReason: "Capacité non négociée" }, "host"]
  ])("shows a read-only reason and no button for %s", (_name, extra, reason) => {
    const onchoose = vi.fn();
    const { container } = render(ChatPermissionRequest, {
      props: { ...base, onchoose, labels: PERMISSION_LABELS_FR, ...extra } as never
    });
    expect(container.querySelectorAll("button")).toHaveLength(0);
    expect(fallbackOf(container)?.dataset.fallback).toBe(reason);
    expect(fallbackOf(container)?.textContent).toContain("Réponds sur le poste");
    if (reason === "host") expect(fallbackOf(container)?.textContent).toContain("Capacité non négociée");
    expect(onchoose).not.toHaveBeenCalled();
  });

  it("falls back when nothing can receive the answer", () => {
    const { container } = render(ChatPermissionRequest, { props: { ...base, choices: codex } });
    expect(container.querySelectorAll("button")).toHaveLength(0);
    expect(fallbackOf(container)?.textContent).toContain("Answer on the device");
  });

  it("never reduces the list: the analysis returns no choice at all", () => {
    const result = analyzePermissionRequest({
      ...base, responder: true, choices: [codex[0], { choiceId: "bad", effect: "allow" } as ChatPermissionChoice]
    });
    expect(result).toEqual({ structured: true, choices: [], fallback: "invalid-choice" });
  });
});

describe("ChatPermissionRequest · outcome and persistence", () => {
  it("shows pending after HTTP 202, then the delivery outcome without buttons", async () => {
    const { container, rerender, getByRole } = render(ChatPermissionRequest, {
      props: { ...base, choices: gemini, onchoose: vi.fn(), outcome: "pending", labels: PERMISSION_LABELS_FR }
    });
    expect(getByRole("status").textContent).toContain("En attente");
    expect(buttons(container).every((b) => b.disabled)).toBe(true);
    await rerender({ outcome: "uncertain" });
    expect(container.querySelector(".st-chatPermission__outcome[data-outcome='uncertain']")?.textContent).toBe("Résultat inconnu");
    expect(container.querySelectorAll("button")).toHaveLength(0);
    await rerender({ outcome: "denied" });
    expect(container.querySelector(".st-chatPermission__outcome")?.textContent).toBe("Envoi refusé");
    await rerender({ outcome: "applied", value: "c2", persistence: "uncertain" });
    const status = getByRole("status").textContent ?? "";
    expect(status).toContain("Autoriser pour les prochaines sessions");
    expect(status).toContain("Appliqué");
    expect(status).toContain("Enregistrement non vérifié");
    expect(status).not.toContain("Règle enregistrée");
  });

  it("shows « Règle enregistrée » only for a verified saved state", async () => {
    const { container, rerender } = render(ChatPermissionRequest, {
      props: { ...base, choices: gemini, outcome: "applied", value: "c2", persistence: "saved", labels: PERMISSION_LABELS_FR }
    });
    expect(container.querySelector("[data-persistence='saved']")?.textContent).toBe("Règle enregistrée");
    await rerender({ persistence: "not_saved" });
    expect(container.textContent).toContain("Règle non enregistrée");
    expect(container.textContent).not.toContain("Règle enregistrée");
    await rerender({ persistence: "not_applicable" });
    expect(container.querySelector(".st-chatPermission__persistence")).toBeNull();
  });
});
