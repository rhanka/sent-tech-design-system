// @vitest-environment jsdom
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { ChatPermissionChoice, StChatPermissionRequest } from "../src/element/dom/chat-code.js";
import { PERMISSION_LABELS_FR } from "../../components-svelte/src/lib/chat-code.js";

beforeAll(async () => { await import("../dist/chat-code.js"); });
afterEach(() => { document.body.replaceChildren(); vi.useRealTimers(); });

const gemini: ChatPermissionChoice[] = [
  { choiceId: "c1", label: "Autoriser pour cette session", effect: "allow", lifetime: "session",
    subjects: ["git status"], destination: "Mémoire de session" },
  { choiceId: "c2", label: "Autoriser pour les prochaines sessions", effect: "allow", lifetime: "persistent",
    scope: "Préfixe de commande", subjects: ["git *"], destination: "~/.gemini/policies/auto-saved.toml",
    account: "repo sentropic", affects: "Résout aussi 1 demande en attente" },
  { choiceId: "c3", label: "Autoriser une fois", effect: "allow", lifetime: "once" },
  { choiceId: "c4", label: "Refuser", effect: "deny", lifetime: "once" }
];
const codex: ChatPermissionChoice[] = [
  { choiceId: "k-accept", label: "Autoriser une fois", effect: "allow", lifetime: "once" },
  { choiceId: "k-decline", label: "Refuser et continuer", effect: "deny", lifetime: "once" },
  { choiceId: "k-cancel", label: "Refuser et interrompre le tour", effect: "interrupt", lifetime: "once" }
];

function mount(extra: Partial<StChatPermissionRequest> = {}) {
  const element = document.createElement("st-chat-permission-request") as StChatPermissionRequest;
  element.assign({ approvalId: "ap-1", toolCallId: "t1", toolName: "run_shell_command", detail: "git status",
    device: "atelier-01", session: "gemini · sentropic", offerRevision: "rev-1", labels: PERMISSION_LABELS_FR,
    choices: gemini, ...extra });
  document.body.append(element);
  const choices: unknown[] = [];
  const reviews: unknown[] = [];
  let count = 0;
  document.addEventListener("st-permission-choice", (event) => {
    expect(event.bubbles && event.composed).toBe(true);
    count += 1;
    choices.push((event as CustomEvent).detail);
  });
  document.addEventListener("st-permission-review", (event) => reviews.push((event as CustomEvent).detail));
  const root = element.shadowRoot!;
  const closed = Object.assign(document.createElement("section"), { hidden: true });
  const buttons = () => [...root.querySelectorAll<HTMLButtonElement>("[data-choice]")]
    .filter((b) => b.localName === "button");
  const button = (id: string) => buttons().find((b) => b.dataset.choice === id)!;
  const review = () => root.querySelector<HTMLElement>(".st-chatPermission__review") ?? closed;
  const reviewButton = (name: string) => root.querySelector<HTMLButtonElement>(`[data-review="${name}"]`)!;
  return { element, root, choices, reviews, buttons, button, review, reviewButton, count: () => count };
}

describe("st-chat-permission-request · CLI-faithful choices", () => {
  it("keeps the CLI order, count and labels for 4 Gemini choices", () => {
    const { buttons } = mount();
    expect(buttons().map((b) => b.textContent)).toEqual([
      "Autoriser pour cette session", "Autoriser pour les prochaines sessions", "Autoriser une fois", "Refuser"
    ]);
    expect(buttons().map((b) => b.dataset.choice)).toEqual(["c1", "c2", "c3", "c4"]);
  });

  it("keeps 3 Codex choices and emits the choiceId unchanged, once", () => {
    const { buttons, button, choices, count } = mount({ choices: codex });
    expect(buttons().map((b) => b.dataset.effect)).toEqual(["allow", "deny", "interrupt"]);
    button("k-cancel").click();
    button("k-cancel").click();
    expect(count()).toBe(1);
    expect(choices).toEqual([{
      approvalId: "ap-1", toolCallId: "t1", value: "k-cancel", choiceId: "k-cancel", offerRevision: "rev-1"
    }]);
  });

  it("shows the CLI label over the DS table, and the table only for a missing label", () => {
    const { buttons } = mount({ choices: [
      { choiceId: "allow-once", label: "Approve", effect: "allow", lifetime: "once" },
      { choiceId: "x", effect: "interrupt", lifetime: "once" }
    ] });
    expect(buttons().map((b) => b.textContent)).toEqual(["Approve", "Refuser et interrompre le tour"]);
  });
});

describe("st-chat-permission-request · terms review", () => {
  it("opens the review first, lists the terms and emits only on confirm", () => {
    const { root, button, review, reviewButton, choices, reviews } = mount();
    button("c2").click();
    expect(choices).toEqual([]);
    expect(reviews).toEqual([{ approvalId: "ap-1", toolCallId: "t1", choiceId: "c2", offerRevision: "rev-1", open: true }]);
    expect(review().hidden).toBe(false);
    expect(root.querySelector<HTMLElement>(".st-chatPermission__actions")?.hidden).toBe(true);
    expect(root.activeElement).toBe(root.querySelector(".st-chatPermission__reviewTitle"));
    const terms = Object.fromEntries([...review().querySelectorAll("dl > div")]
      .map((row) => [row.firstElementChild?.textContent, row.lastElementChild?.textContent]));
    expect(terms).toEqual({
      "Poste": "atelier-01", "Session": "gemini · sentropic", "Opération": "run_shell_command",
      "Couvre": "Préfixe de commandegit *", "Compte ou espace": "repo sentropic",
      "Destination de la règle": "~/.gemini/policies/auto-saved.toml", "Durée": "Prochaines sessions",
      "Autres demandes en attente": "Résout aussi 1 demande en attente"
    });
    const confirm = reviewButton("confirm");
    confirm.click();
    confirm.click();
    expect(choices).toEqual([{
      approvalId: "ap-1", toolCallId: "t1", value: "c2", choiceId: "c2", offerRevision: "rev-1", reviewed: true
    }]);
    expect(review().hidden).toBe(true);
  });

  it("keeps a once choice direct", () => {
    const { button, choices, reviews } = mount();
    button("c3").click();
    expect(reviews).toEqual([]);
    expect(choices).toEqual([{ approvalId: "ap-1", toolCallId: "t1", value: "c3", choiceId: "c3", offerRevision: "rev-1" }]);
  });

  it("Back and Escape cancel without answering and restore the choices", () => {
    const { root, button, review, reviewButton, choices, reviews } = mount();
    button("c1").click();
    reviewButton("back").click();
    expect(review().hidden).toBe(true);
    expect(root.activeElement).toBe(button("c1"));
    button("c2").click();
    const outer = vi.fn();
    document.addEventListener("keydown", outer);
    reviewButton("confirm").dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, composed: true }));
    document.removeEventListener("keydown", outer);
    expect(outer).not.toHaveBeenCalled();
    expect(review().hidden).toBe(true);
    expect(choices).toEqual([]);
    expect(reviews.filter((r) => !(r as { open: boolean }).open)).toEqual([
      { approvalId: "ap-1", toolCallId: "t1", choiceId: "c1", offerRevision: "rev-1", open: false, reason: "back" },
      { approvalId: "ap-1", toolCallId: "t1", choiceId: "c2", offerRevision: "rev-1", open: false, reason: "escape" }
    ]);
    button("c3").click();
    expect(choices).toHaveLength(1);
  });

  it("expiry, loss of control or a new revision close the review without answering", () => {
    vi.useFakeTimers();
    vi.setSystemTime(1_000);
    const { element, button, review, reviewButton, choices, reviews } = mount({ expiresAt: 5_000 });
    button("c2").click();
    const stale = reviewButton("confirm");
    vi.advanceTimersByTime(4_001);
    expect(review().hidden).toBe(true);
    stale.click();
    element.assign({ expiresAt: 50_000 });
    button("c2").click();
    element.disabled = true;
    expect(review().hidden).toBe(true);
    element.disabled = false;
    button("c2").click();
    element.offerRevision = "rev-2";
    expect(review().hidden).toBe(true);
    expect(choices).toEqual([]);
    expect(reviews.filter((r) => !(r as { open: boolean }).open).map((r) => (r as { reason: string }).reason))
      .toEqual(["expired", "control", "changed"]);
  });
});

describe("st-chat-permission-request · control, change and keyboard", () => {
  it("controlled = false locks the choices and closes an open review without answering", () => {
    const { element, button, review, reviewButton, choices, reviews } = mount();
    button("c2").click();
    const stale = reviewButton("confirm");
    element.controlled = false;
    expect(review().hidden).toBe(true);
    stale.click();
    expect(button("c3").getAttribute("aria-disabled")).toBe("true");
    button("c3").click();
    button("c1").click();
    expect(review().hidden).toBe(true);
    expect(choices).toEqual([]);
    expect(reviews.filter((r) => !(r as { open: boolean }).open)).toEqual([
      { approvalId: "ap-1", toolCallId: "t1", choiceId: "c2", offerRevision: "rev-1", open: false, reason: "control" }
    ]);
    // undefined keeps the default (controlled).
    element.assign({ controlled: undefined });
    expect(button("c3").hasAttribute("aria-disabled")).toBe(false);
    button("c3").click();
    expect(choices).toHaveLength(1);
  });

  it.each([
    ["device", { device: "atelier-02" }], ["session", { session: "autre" }], ["operation", { operation: "Écrire" }],
    ["target", { target: "/tmp/x" }], ["detail", { detail: "git push" }]
  ])("without offerRevision, a %s change closes the review with reason changed", (_name, change) => {
    const { element, button, review, choices, reviews } = mount();
    element.assign({ offerRevision: undefined });
    button("c2").click();
    element.assign(change as Partial<StChatPermissionRequest>);
    expect(review().hidden).toBe(true);
    expect(choices).toEqual([]);
    expect(reviews.filter((r) => !(r as { open: boolean }).open)).toEqual([
      { approvalId: "ap-1", toolCallId: "t1", choiceId: "c2", open: false, reason: "changed" }
    ]);
  });

  it("with an offerRevision, a card term change keeps the review open", () => {
    const { element, button, review } = mount();
    button("c2").click();
    element.session = "autre";
    expect(review().hidden).toBe(false);
  });

  it("shows « Non communiqué » for blank optional review terms", () => {
    const { root, button } = mount({ session: "  ", choices: [{ ...gemini[1]!, account: "", affects: " " }, gemini[3]!] });
    button("c2").click();
    const term = (name: string) => [...root.querySelectorAll(".st-chatPermission__terms > div")]
      .find((row) => row.firstElementChild?.textContent === name)?.lastElementChild?.textContent;
    expect(term(PERMISSION_LABELS_FR.session!)).toBe(PERMISSION_LABELS_FR.notReported);
    expect(term(PERMISSION_LABELS_FR.account!)).toBe(PERMISSION_LABELS_FR.notReported);
    expect(term(PERMISSION_LABELS_FR.affects!)).toBe(PERMISSION_LABELS_FR.notReported);
  });

  it("a new toolCallId on the same approvalId releases the local lock", () => {
    const { element, button, choices } = mount();
    button("c3").click();
    expect(button("c4").getAttribute("aria-disabled")).toBe("true");
    element.toolCallId = "t2";
    expect(button("c4").hasAttribute("aria-disabled")).toBe(false);
    button("c4").click();
    expect(choices).toHaveLength(2);
  });

  it("arrows, Home and End move between choices and between review buttons", () => {
    const { root, button, reviewButton } = mount();
    const key = (k: string) => (root.activeElement as HTMLElement)
      .dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true, composed: true, cancelable: true }));
    button("c1").focus();
    key("ArrowRight");
    expect(root.activeElement).toBe(button("c2"));
    key("ArrowDown");
    expect(root.activeElement).toBe(button("c3"));
    key("End");
    expect(root.activeElement).toBe(button("c4"));
    key("ArrowRight");
    expect(root.activeElement).toBe(button("c1"));
    key("ArrowLeft");
    expect(root.activeElement).toBe(button("c4"));
    key("Home");
    expect(root.activeElement).toBe(button("c1"));
    key("ArrowUp");
    expect(root.activeElement).toBe(button("c4"));
    button("c2").click();
    reviewButton("back").focus();
    key("ArrowRight");
    expect(root.activeElement).toBe(reviewButton("confirm"));
    key("Home");
    expect(root.activeElement).toBe(reviewButton("back"));
  });
});

describe("st-chat-permission-request · fallback", () => {
  it.each([
    ["empty list", { choices: [] }, "no-choices"],
    ["unsupported effect", { choices: [codex[0], { choiceId: "z", label: "Z", effect: "sandbox" } as never] }, "invalid-choice"],
    ["missing detail", { choices: codex, detail: undefined }, "missing-detail"],
    ["missing scope", { choices: [{ ...gemini[1], subjects: [] }, gemini[3]] }, "missing-scope"],
    ["missing responder", { choices: codex, approvalId: undefined }, "no-responder"],
    ["host reason", { choices: codex, fallbackReason: "Capacité non négociée" }, "host"]
  ])("%s: read-only reason, « Réponds sur le poste » and no visible button", (_name, extra, reason) => {
    const { root, choices } = mount(extra as Partial<StChatPermissionRequest>);
    const fallback = root.querySelector<HTMLElement>(".st-chatPermission__fallback")!;
    expect(fallback.hidden).toBe(false);
    expect(fallback.dataset.fallback).toBe(reason);
    expect(fallback.textContent).toContain("Réponds sur le poste");
    expect(root.querySelectorAll("button")).toHaveLength(0);
    expect(choices).toEqual([]);
  });
});

describe("st-chat-permission-request · outcome", () => {
  it("renders pending, the delivery outcome and persistence separately", () => {
    const { element, root } = mount({ outcome: "pending" });
    const status = () => root.querySelector<HTMLElement>('[role="status"]')!;
    expect(status().textContent).toBe("En attente de l’agent");
    element.outcome = "uncertain";
    expect(root.querySelector(".st-chatPermission__outcome")?.textContent).toBe("Résultat inconnu");
    expect(root.querySelector<HTMLElement>(".st-chatPermission__actions")?.hidden).toBe(true);
    element.assign({ outcome: "applied", value: "c2", persistence: "uncertain" });
    expect(status().textContent).toBe("Décision: Autoriser pour les prochaines sessions" + "Appliqué" + "Enregistrement non vérifié");
    expect(status().textContent).not.toContain("Règle enregistrée");
    element.persistence = "saved";
    expect(root.querySelector<HTMLElement>(".st-chatPermission__persistence")?.textContent).toBe("Règle enregistrée");
    element.persistence = "not_applicable";
    expect(root.querySelector<HTMLElement>(".st-chatPermission__persistence")?.hidden).toBe(true);
    element.outcome = "denied";
    expect(root.querySelector(".st-chatPermission__outcome")?.textContent).toBe("Envoi refusé");
  });
});
