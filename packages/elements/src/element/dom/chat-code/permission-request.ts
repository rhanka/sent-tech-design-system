import {
  normalizePermissionChoices, type ChatPermissionChoice, type ChatPermissionProperties
} from "../../../../../components-svelte/src/lib/chat-code.js";
import { ChatCodeElement, h, icon, properties, reconcile, setText } from "./base.js";

export interface ChatPermissionLabels {
  title: string; tool: string; decision: string; choices: string; pending: string; expired: string;
}
const LABELS: ChatPermissionLabels = {
  title: "Permission requested", tool: "Tool", decision: "Decision", choices: "Permission choices",
  pending: "Waiting for the agent", expired: "Request expired"
};

export interface StChatPermissionRequest extends ChatPermissionProperties { labels?: Partial<ChatPermissionLabels> }

/**
 * Controlled approval card. A click only emits an intent and locks the card;
 * `value` is set by the host once the decision is authoritative. Escape never
 * decides and nothing is focused automatically.
 */
export class StChatPermissionRequest extends ChatCodeElement {
  /** approvalId of the intent already sent, until the host answers or refuses. */
  private sent: string | undefined;
  /** A new request or a new host refusal re-enables the choices. */
  private seen = "";
  private timer: ReturnType<typeof setTimeout> | undefined;
  private readonly view = (() => {
    const card = h("div", "st-chatPermission");
    card.setAttribute("role", "group");
    card.setAttribute("aria-labelledby", "title");
    const header = h("div", "st-chatPermission__header");
    const glyph = h("span", "st-chatPermission__icon");
    glyph.append(icon("shield", 18));
    const heading = h("div", "st-chatPermission__heading");
    const title = h("p", "st-chatPermission__title");
    title.id = "title";
    const tool = h("p", "st-chatPermission__tool");
    const toolLabel = h("span", "st-chatPermission__toolLabel");
    const toolName = h("code", "st-chatPermission__toolName");
    tool.append(toolLabel, toolName);
    heading.append(title, tool);
    header.append(glyph, heading);
    const desc = h("div", "st-chatPermission__desc");
    desc.id = "desc";
    const reason = h("p", "st-chatPermission__reason");
    const scope = h("p", "st-chatPermission__reason st-chatPermission__scope");
    const detail = h("pre", "st-chatCode");
    detail.append(h("code"));
    desc.append(reason, scope, detail);
    const error = h("p", "st-chatPermission__error");
    error.setAttribute("role", "alert");
    const status = h("p", "st-chatPermission__status");
    status.setAttribute("role", "status");
    const actions = h("div", "st-chatPermission__actions");
    actions.setAttribute("role", "group");
    card.append(header, desc, error, status, actions);
    this.root.append(card);
    return { card, title, toolLabel, toolName, desc, reason, scope, detail, error, status, actions };
  })();

  private expired() {
    if (this.expiresAt === undefined) return false;
    const at = typeof this.expiresAt === "number" ? this.expiresAt : Date.parse(this.expiresAt);
    // Fails closed like ChatPermissionRequest.svelte: an unparseable deadline is expired.
    return !Number.isFinite(at) || Date.now() >= at;
  }

  private choose(choice: ChatPermissionChoice) {
    // Detached, resolved, locked or incomplete requests never produce an intent.
    if (!this.isConnected || this.locked() || !this.approvalId || !this.toolCallId) return;
    this.sent = this.approvalId;
    this.render();
    this.emit("st-permission-choice", { approvalId: this.approvalId, toolCallId: this.toolCallId, value: choice.value });
  }

  private locked() {
    return Boolean(this.disabled || this.pending || this.sent !== undefined || this.value !== undefined || this.expired());
  }

  protected render() {
    const v = this.view;
    const labels = { ...LABELS, ...this.labels };
    const seen = JSON.stringify([this.approvalId, this.error]);
    const resolved = this.value !== undefined;
    // A host response (new target, refusal, pending or resolution) releases the local lock.
    if (seen !== this.seen || this.pending || resolved) { this.seen = seen; this.sent = undefined; }
    const expired = !resolved && this.expired();
    const choices = normalizePermissionChoices(this.choices);
    const toolName = this.toolName ?? this.toolCallId ?? "";
    v.card.className = "st-chatPermission" + (resolved ? " st-chatPermission--resolved" : "");
    if (this.toolCallId) v.card.dataset.toolCallId = this.toolCallId;
    else delete v.card.dataset.toolCallId;
    if (this.approvalId) v.card.dataset.approvalId = this.approvalId;
    else delete v.card.dataset.approvalId;
    v.card.toggleAttribute("data-resolved", resolved);
    v.card.setAttribute("aria-busy", String(Boolean(this.pending || this.sent)));
    setText(v.title, labels.title);
    setText(v.toolLabel, labels.tool);
    setText(v.toolName, toolName);
    v.desc.hidden = !this.reason && !this.scope && !this.detail;
    if (v.desc.hidden) v.card.removeAttribute("aria-describedby");
    else v.card.setAttribute("aria-describedby", "desc");
    v.reason.hidden = !this.reason;
    setText(v.reason, this.reason ?? "");
    v.scope.hidden = !this.scope;
    setText(v.scope, this.scope ?? "");
    v.detail.hidden = !this.detail;
    setText(v.detail.firstElementChild!, this.detail ?? "");
    v.error.hidden = !this.error;
    setText(v.error, this.error ?? "");
    const chosen = choices.find((choice) => choice.value === this.value);
    const status = resolved ? `${labels.decision}: ${chosen?.label ?? this.value}`
      : expired ? labels.expired : this.pending || this.sent ? labels.pending : "";
    v.status.hidden = !status;
    setText(v.status, status);
    v.actions.hidden = resolved;
    v.actions.setAttribute("aria-label", labels.choices);
    const locked = this.locked();
    reconcile(v.actions, choices, (choice) => choice.value, () => "button", (choice) => {
      const button = h("button");
      button.type = "button";
      button.onclick = () => this.choose(choices.find((entry) => entry.value === button.dataset.choice) ?? choice);
      return button;
    }, (node, choice) => {
      const button = node as HTMLButtonElement;
      button.className = `st-button st-button--${choice.variant ?? "secondary"} st-button--sm`;
      button.dataset.choice = choice.value;
      button.disabled = Boolean(this.disabled);
      // aria-disabled keeps focus on the pressed button while the host decides.
      if (locked && !this.disabled) button.setAttribute("aria-disabled", "true");
      else button.removeAttribute("aria-disabled");
      button.setAttribute("aria-label", `${choice.label}: ${toolName}`);
      setText(button, choice.label);
    });
    clearTimeout(this.timer);
    const at = typeof this.expiresAt === "string" ? Date.parse(this.expiresAt) : this.expiresAt;
    if (!resolved && !expired && at !== undefined && Number.isFinite(at)) {
      this.timer = setTimeout(() => this.isConnected && this.render(), Math.min(at - Date.now() + 1, 2 ** 31 - 1));
    }
  }

  disconnectedCallback() { clearTimeout(this.timer); }
}
properties(StChatPermissionRequest, [
  "approvalId", "toolCallId", "toolName", "reason", "detail", "scope", "expiresAt", "choices", "disabled",
  "pending", "value", "error", "controlled", "cancelValue", "labels"
]);
