import {
  analyzePermissionRequest, normalizePermissionChoices, permissionOutcomeText, resolvePermissionLabels,
  type ChatCodeIntentMap, type ChatPermissionLabelOverrides, type ChatPermissionProperties,
  type ChatPermissionResolvedChoice, type ChatPermissionReviewCancel
} from "../../../../../components-svelte/src/lib/chat-code.js";
import { ChatCodeElement, h, icon, properties, reconcile, setText } from "./base.js";

export interface StChatPermissionRequest extends ChatPermissionProperties { labels?: ChatPermissionLabelOverrides }

interface OpenReview {
  choice: ChatPermissionResolvedChoice; approvalId: string; toolCallId: string; offerRevision?: string | undefined;
  /** Card terms shown in the review; compared only when the host sends no offerRevision. */
  terms: string;
}

const NAV_KEYS = ["ArrowRight", "ArrowLeft", "ArrowDown", "ArrowUp", "Home", "End"];

/**
 * Controlled approval card. Choices keep the CLI order, count and labels. A
 * once choice emits an intent and locks the card; a reusable choice first
 * opens a terms review and only an explicit confirm emits. Back, Escape,
 * expiry or loss of control close the review without answering. An
 * incomplete request shows a read-only reason and no button. `value` is set
 * by the host once the decision is authoritative; nothing is focused on load.
 */
export class StChatPermissionRequest extends ChatCodeElement {
  /** approvalId of the intent already sent, until the host answers or refuses. */
  private sent: string | undefined;
  /** A new request or a new host refusal re-enables the choices. */
  private seen = "";
  private review: OpenReview | undefined;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private readonly view = (() => {
    const card = h("div", "st-chatPermission st-chatRequest");
    card.dataset.kind = "permission";
    card.setAttribute("role", "group");
    card.setAttribute("aria-labelledby", "title");
    const header = h("div", "st-chatPermission__header st-chatRequest__header");
    const glyph = h("span", "st-chatPermission__icon st-chatRequest__icon");
    glyph.append(icon("shield", 18));
    const heading = h("div", "st-chatPermission__heading st-chatRequest__heading");
    const title = h("p", "st-chatPermission__title st-chatRequest__title");
    title.id = "title";
    title.tabIndex = -1;
    const tool = h("p", "st-chatPermission__tool");
    const toolLabel = h("span", "st-chatPermission__toolLabel");
    const toolName = h("code", "st-chatPermission__toolName");
    tool.append(toolLabel, toolName);
    heading.append(title, tool);
    header.append(glyph, heading);
    const desc = h("div", "st-chatPermission__desc");
    desc.id = "desc";
    const operation = h("p", "st-chatPermission__reason st-chatPermission__operation");
    const reason = h("p", "st-chatPermission__reason");
    const scope = h("p", "st-chatPermission__reason st-chatPermission__scope");
    const target = h("p", "st-chatPermission__reason st-chatPermission__target");
    const targetLabel = h("span");
    const targetCode = h("code");
    target.append(targetLabel, targetCode);
    const detail = h("pre", "st-chatCode");
    detail.append(h("code"));
    desc.append(operation, reason, scope, target, detail);
    const status = h("p", "st-chatPermission__status");
    status.setAttribute("role", "status");
    const statusText = h("span");
    const outcome = h("span", "st-chatPermission__outcome");
    const persistence = h("span", "st-chatPermission__persistence");
    status.append(statusText, outcome, persistence);
    const error = h("p", "st-chatPermission__error");
    error.setAttribute("role", "alert");
    const fallback = h("div", "st-chatPermission__fallback");
    const fallbackReason = h("p", "st-chatPermission__fallbackReason");
    const fallbackAction = h("p", "st-chatPermission__fallbackAction");
    const fallbackStrong = h("strong");
    fallbackAction.append(fallbackStrong);
    fallback.append(fallbackReason, fallbackAction);
    const review = h("section", "st-chatPermission__review");
    review.setAttribute("aria-labelledby", "review-title");
    const reviewTitle = h("p", "st-chatPermission__reviewTitle");
    reviewTitle.id = "review-title";
    reviewTitle.tabIndex = -1;
    const reviewText = h("span");
    const reviewChoice = h("strong");
    reviewTitle.append(reviewText, reviewChoice);
    const terms = h("dl", "st-chatPermission__terms");
    const reviewActions = h("div", "st-chatPermission__actions st-chatRequest__actions");
    reviewActions.setAttribute("role", "group");
    const back = h("button", "st-button st-button--secondary st-button--sm");
    back.type = "button";
    back.dataset.review = "back";
    back.onclick = () => this.closeReview("back", true);
    const confirm = h("button", "st-button st-button--primary st-button--sm");
    confirm.type = "button";
    confirm.dataset.review = "confirm";
    confirm.onclick = () => this.confirm();
    reviewActions.append(back, confirm);
    review.append(reviewTitle, terms, reviewActions);
    const actions = h("div", "st-chatPermission__actions st-chatRequest__actions");
    actions.setAttribute("role", "group");
    // The review section is attached only while open: a fallback card holds no button at all.
    card.append(header, desc, status, error, fallback, actions);
    card.addEventListener("keydown", (event) => {
      if (this.review && event.key === "Escape") {
        // Escape backs out of the review; it never answers.
        event.preventDefault();
        event.stopPropagation();
        this.closeReview("escape", true);
        return;
      }
      if (!NAV_KEYS.includes(event.key) || this.locked()) return;
      // Arrows, Home and End move between the visible buttons, like ChatPermissionRequest.svelte.
      const list = Array.from((this.review ? reviewActions : actions).children as HTMLCollectionOf<HTMLButtonElement>)
        .filter((button) => !button.disabled && !button.hidden);
      const index = list.indexOf(this.root.activeElement as HTMLButtonElement);
      if (index === -1) return;
      event.preventDefault();
      let next = index;
      if (event.key === "ArrowRight" || event.key === "ArrowDown") next = (index + 1) % list.length;
      if (event.key === "ArrowLeft" || event.key === "ArrowUp") next = (index - 1 + list.length) % list.length;
      if (event.key === "Home") next = 0;
      if (event.key === "End") next = list.length - 1;
      list[next]?.focus();
    });
    this.root.append(card);
    return {
      card, title, toolLabel, toolName, desc, operation, reason, scope, target, targetLabel, targetCode, detail,
      status, statusText, outcome, persistence, error, fallback, fallbackReason, fallbackStrong, review,
      reviewTitle, reviewText, reviewChoice, terms, reviewActions, back, confirm, actions
    };
  })();

  private labelSet() { return resolvePermissionLabels(this.labels); }

  private analysis(labels = this.labelSet()) {
    return analyzePermissionRequest({
      choices: this.choices, detail: this.detail, device: this.device, approvalId: this.approvalId,
      toolCallId: this.toolCallId, fallbackReason: this.fallbackReason, responder: true
    }, labels);
  }

  private expired() {
    if (this.expiresAt === undefined) return false;
    const at = typeof this.expiresAt === "number" ? this.expiresAt : Date.parse(this.expiresAt);
    // Fails closed like ChatPermissionRequest.svelte: an unparseable deadline is expired.
    return !Number.isFinite(at) || Date.now() >= at;
  }

  private final() {
    return this.value !== undefined || permissionOutcomeText(this.outcome, undefined, this.labelSet()).final;
  }

  /** Card terms an open review depends on, beyond the choice itself. */
  private terms() {
    return JSON.stringify([this.device, this.session, this.operation, this.target, this.detail]);
  }

  private locked() {
    // controlled === false is loss of control (observer); undefined keeps the default true.
    return Boolean(this.disabled || this.controlled === false || this.pending || this.outcome === "pending" || this.sent !== undefined
      || this.final() || this.expired());
  }

  private intent(choice: ChatPermissionResolvedChoice, structured: boolean, reviewed: boolean) {
    return {
      approvalId: this.approvalId!, toolCallId: this.toolCallId!, value: choice.value,
      ...(structured ? { choiceId: choice.value } : {}),
      ...(this.offerRevision !== undefined ? { offerRevision: this.offerRevision } : {}),
      ...(reviewed ? { reviewed: true as const } : {})
    } satisfies ChatCodeIntentMap["st-permission-choice"];
  }

  private choose(value: string) {
    // Detached, resolved, locked or incomplete requests never produce an intent.
    if (!this.isConnected || this.review || this.locked() || !this.approvalId || !this.toolCallId) return;
    const analysis = this.analysis();
    const choice = analysis.choices.find((entry) => entry.value === value);
    if (analysis.fallback || !choice) return;
    if (choice.reusable) {
      // First press only opens the terms review.
      this.review = {
        choice, approvalId: this.approvalId, toolCallId: this.toolCallId, offerRevision: this.offerRevision,
        terms: this.terms()
      };
      this.render();
      this.emit("st-permission-review", {
        approvalId: this.approvalId, toolCallId: this.toolCallId, choiceId: choice.value,
        ...(this.offerRevision !== undefined ? { offerRevision: this.offerRevision } : {}), open: true
      });
      this.view.reviewTitle.focus();
      return;
    }
    this.sent = this.approvalId;
    this.render();
    this.emit("st-permission-choice", this.intent(choice, analysis.structured, false));
  }

  private confirm() {
    const open = this.review;
    if (!open || !this.isConnected || this.locked() || open.approvalId !== this.approvalId
      || open.toolCallId !== this.toolCallId || open.offerRevision !== this.offerRevision) return;
    this.review = undefined;
    this.sent = open.approvalId;
    this.render();
    this.emit("st-permission-choice", this.intent(open.choice, true, true));
    this.restoreFocus(open.choice.value);
  }

  private closeReview(cause: ChatPermissionReviewCancel, user: boolean) {
    const open = this.review;
    if (!open) return;
    this.review = undefined;
    this.render();
    this.reviewClosed(open, cause, user);
  }

  private reviewClosed(open: OpenReview, cause: ChatPermissionReviewCancel, focus: boolean) {
    this.emit("st-permission-review", {
      approvalId: open.approvalId, toolCallId: open.toolCallId, choiceId: open.choice.value,
      ...(open.offerRevision !== undefined ? { offerRevision: open.offerRevision } : {}), open: false, reason: cause
    });
    if (focus) this.restoreFocus(open.choice.value);
  }

  private restoreFocus(value: string) {
    const origin = Array.from(this.view.actions.children as HTMLCollectionOf<HTMLButtonElement>)
      .find((button) => button.dataset.choice === value);
    if (origin && !origin.disabled && !origin.hidden && !this.view.actions.hidden) origin.focus();
    else this.view.title.focus();
  }

  protected render() {
    const v = this.view;
    const labels = this.labelSet();
    const seen = JSON.stringify([this.approvalId, this.toolCallId, this.error]);
    const resolved = this.value !== undefined;
    // A host response (new target, refusal, pending, outcome or resolution) releases the local lock.
    if (seen !== this.seen || this.pending || this.outcome !== undefined || resolved) {
      this.seen = seen;
      this.sent = undefined;
    }
    const analysis = this.analysis(labels);
    const result = permissionOutcomeText(this.outcome, this.persistence, labels);
    const final = resolved || result.final;
    const expired = !final && this.expired();
    const waiting = Boolean(this.pending || this.outcome === "pending" || this.sent);
    // Expiry, loss of control or any material change closes the review without an answer.
    let closed: { open: OpenReview; cause: ChatPermissionReviewCancel; focus: boolean } | undefined;
    if (this.review) {
      const open = this.review;
      const current = analysis.choices.find((entry) => entry.value === open.choice.value);
      const cause: ChatPermissionReviewCancel | undefined = expired ? "expired"
        : open.approvalId !== this.approvalId || open.toolCallId !== this.toolCallId
          || open.offerRevision !== this.offerRevision || !current
          || JSON.stringify(current) !== JSON.stringify(open.choice)
          // Without an offerRevision, any change to the reviewed card terms is material.
          || (open.offerRevision === undefined && open.terms !== this.terms()) ? "changed"
          : this.locked() ? "control" : undefined;
      if (cause) {
        closed = { open, cause, focus: v.review.contains(this.root.activeElement) };
        this.review = undefined;
      }
    }
    const review = this.review;
    const toolName = this.toolName ?? this.toolCallId ?? "";
    v.card.className = "st-chatPermission st-chatRequest" + (final ? " st-chatPermission--resolved resolved" : "");
    if (this.toolCallId) v.card.dataset.toolCallId = this.toolCallId;
    else delete v.card.dataset.toolCallId;
    if (this.approvalId) v.card.dataset.approvalId = this.approvalId;
    else delete v.card.dataset.approvalId;
    if (this.outcome) v.card.dataset.outcome = this.outcome;
    else delete v.card.dataset.outcome;
    v.card.toggleAttribute("data-resolved", final);
    v.card.setAttribute("aria-busy", String(waiting && !final));
    setText(v.title, labels.title);
    setText(v.toolLabel, labels.tool);
    setText(v.toolName, toolName);
    v.desc.hidden = !this.reason && !this.scope && !this.detail && !this.operation && !this.target;
    if (v.desc.hidden) v.card.removeAttribute("aria-describedby");
    else v.card.setAttribute("aria-describedby", "desc");
    v.operation.hidden = !this.operation;
    setText(v.operation, this.operation ?? "");
    v.reason.hidden = !this.reason;
    setText(v.reason, this.reason ?? "");
    v.scope.hidden = !this.scope;
    setText(v.scope, this.scope ?? "");
    v.target.hidden = !this.target;
    setText(v.targetLabel, `${labels.target}: `);
    setText(v.targetCode, this.target ?? "");
    v.detail.hidden = !this.detail;
    setText(v.detail.firstElementChild!, this.detail ?? "");
    v.error.hidden = !this.error || final;
    setText(v.error, this.error ?? "");
    const chosen = normalizePermissionChoices(this.choices, labels).find((choice) => choice.value === this.value);
    const status = resolved ? `${labels.decision}: ${chosen?.label ?? this.value}`
      : final ? "" : expired ? labels.expired : waiting ? labels.pending : "";
    setText(v.statusText, status);
    v.outcome.hidden = !result.delivery;
    setText(v.outcome, result.delivery ?? "");
    if (this.outcome) v.outcome.dataset.outcome = this.outcome;
    else delete v.outcome.dataset.outcome;
    v.persistence.hidden = !result.saved;
    setText(v.persistence, result.saved ?? "");
    if (this.persistence) v.persistence.dataset.persistence = this.persistence;
    else delete v.persistence.dataset.persistence;
    v.status.hidden = !status && !result.delivery && !result.saved;

    // Fallback: the whole request stays on the device, with no button at all.
    v.fallback.hidden = final || !analysis.fallback;
    if (analysis.fallback) v.fallback.dataset.fallback = analysis.fallback;
    else delete v.fallback.dataset.fallback;
    setText(v.fallbackReason, analysis.fallback === "host" ? this.fallbackReason ?? ""
      : analysis.fallback ? labels.fallbackReasons[analysis.fallback] : "");
    setText(v.fallbackStrong, labels.fallbackAction);

    if (!review) v.review.remove();
    else {
      if (!v.review.isConnected) v.card.append(v.review);
      const choice = review.choice;
      // A blank optional term reads as not reported, never as an empty cell.
      const reported = (text: string | undefined) => text?.trim() ? text : labels.notReported;
      v.review.dataset.choice = choice.value;
      setText(v.reviewText, `${labels.reviewTitle}: `);
      setText(v.reviewChoice, choice.label);
      const rows: Array<[string, string, string | string[]]> = [
        ["device", labels.device, this.device ?? ""],
        ["session", labels.session, reported(this.session)],
        ["operation", labels.operation, this.operation ?? toolName],
        ...(this.target ? [["target", labels.target, [this.target]] as [string, string, string[]]] : []),
        ["subjects", labels.subjects, choice.subjects ?? []],
        ["account", labels.account, reported(choice.account)],
        ["destination", labels.destination, choice.destination ?? ""],
        ["lifetime", labels.lifetime, labels.lifetimes[choice.lifetime!] ?? ""],
        ["affects", labels.affects, reported(choice.affects)]
      ];
      reconcile(v.terms, rows, (row) => row[0], () => "div", () => {
        const row = h("div");
        row.append(h("dt"), h("dd"));
        return row;
      }, (node, [key, label, content]) => {
        setText(node.firstElementChild!, label);
        const dd = node.lastElementChild!;
        if (typeof content === "string") { setText(dd, content); return; }
        // Subjects and targets are literal code; scope summary leads the list.
        const items: HTMLElement[] = [];
        if (key === "subjects" && choice.scope) items.push(h("span", "st-chatPermission__termScope", choice.scope));
        const list = key === "subjects" ? h("ul", "st-chatPermission__subjects") : null;
        for (const entry of content) {
          const code = h("code", "", entry);
          if (list) { const li = h("li"); li.append(code); list.append(li); } else items.push(code);
        }
        if (list) items.push(list);
        dd.replaceChildren(...items);
      });
      v.reviewActions.setAttribute("aria-label", labels.reviewTitle);
      setText(v.back, labels.back);
      setText(v.confirm, labels.confirm);
      v.confirm.setAttribute("aria-label", `${labels.confirm}: ${choice.label}`);
    }

    const choices = analysis.choices;
    v.actions.hidden = final || !!analysis.fallback || !!review;
    v.actions.setAttribute("aria-label", labels.choices);
    const locked = this.locked();
    reconcile(v.actions, choices, (choice) => choice.value, () => "button", () => {
      const button = h("button");
      button.type = "button";
      button.onclick = () => this.choose(button.dataset.choice ?? "");
      return button;
    }, (node, choice) => {
      const button = node as HTMLButtonElement;
      button.className = `st-button st-button--${choice.variant ?? "secondary"} st-button--sm`;
      button.dataset.choice = choice.value;
      if (choice.effect) button.dataset.effect = choice.effect;
      else delete button.dataset.effect;
      if (choice.lifetime) button.dataset.lifetime = choice.lifetime;
      else delete button.dataset.lifetime;
      button.disabled = Boolean(this.disabled);
      // aria-disabled keeps focus on the pressed button while the host decides.
      if (locked && !this.disabled) button.setAttribute("aria-disabled", "true");
      else button.removeAttribute("aria-disabled");
      button.setAttribute("aria-label", `${choice.label}: ${toolName}`);
      setText(button, choice.label);
    });
    clearTimeout(this.timer);
    const at = typeof this.expiresAt === "string" ? Date.parse(this.expiresAt) : this.expiresAt;
    if (!final && !expired && at !== undefined && Number.isFinite(at)) {
      this.timer = setTimeout(() => this.isConnected && this.render(), Math.min(at - Date.now() + 1, 2 ** 31 - 1));
    }
    // The DOM is current: report the closed review once, then restore focus if it was inside.
    if (closed) this.reviewClosed(closed.open, closed.cause, closed.focus);
  }

  disconnectedCallback() { clearTimeout(this.timer); }
}
properties(StChatPermissionRequest, [
  "approvalId", "toolCallId", "toolName", "reason", "detail", "scope", "expiresAt", "choices", "disabled",
  "pending", "value", "error", "controlled", "cancelValue", "labels", "operation", "target", "device", "session",
  "offerRevision", "fallbackReason", "outcome", "persistence"
]);
