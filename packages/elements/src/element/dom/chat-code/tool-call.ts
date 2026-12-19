import {
  DEFAULT_TOOL_CALL_STATUS_LABELS, TOOL_CALL_STATUS_TONES, formatChatDuration, normalizeToolCallStatus,
  stringifyChatPayload, type ChatToolCallProperties, type ChatToolCallStatus
} from "../../../../../components-svelte/src/lib/chat-code.js";
import { ChatCodeElement, h, icon, properties, setText } from "./base.js";

export interface ChatToolCallLabels { args: string; result: string; duration: string; truncated: string }
const LABELS: ChatToolCallLabels = { args: "Arguments", result: "Result", duration: "Duration", truncated: "Output truncated" };

export interface StChatToolCall extends ChatToolCallProperties {
  statusLabels?: Partial<Record<ChatToolCallStatus, string>>;
  labels?: Partial<ChatToolCallLabels>;
}

/** One tool invocation. Arguments and results are always rendered as text. */
export class StChatToolCall extends ChatCodeElement {
  private readonly view = (() => {
    const card = h("section", "st-chatToolCall");
    const header = h("header", "st-chatToolCall__header");
    const toggle = h("button", "st-chatToolCall__toggle");
    toggle.type = "button";
    toggle.setAttribute("aria-controls", "body");
    const chevron = h("span", "st-chatToolCall__chevron");
    chevron.append(icon("chevron"));
    const glyph = h("span", "st-chatToolCall__icon");
    glyph.append(icon("wrench"));
    const name = h("span", "st-chatToolCall__name");
    const summary = h("span", "st-chatToolCall__summary");
    toggle.append(chevron, glyph, name, summary);
    const meta = h("span", "st-chatToolCall__meta");
    const duration = h("span", "st-chatToolCall__duration");
    const durationLabel = h("span", "st-chatToolCall__srOnly");
    const durationText = h("span");
    duration.append(durationLabel, durationText);
    const tag = h("span", "st-tag st-tag--sm st-chatToolCall__status");
    const status = h("span", "st-tag__label");
    tag.append(status);
    meta.append(duration, tag);
    header.append(toggle, meta);
    const body = h("div", "st-chatToolCall__body");
    body.id = "body";
    const section = () => {
      const part = h("div", "st-chatToolCall__section");
      const pre = h("pre", "st-chatCode");
      pre.tabIndex = 0;
      pre.append(h("code"));
      part.append(h("p", "st-chatToolCall__sectionLabel"), pre);
      return part;
    };
    const args = section();
    const result = section();
    // Outside the body, as in ChatToolCall.svelte: visible while collapsed.
    const truncated = h("p", "st-chatToolCall__notice");
    body.append(args, result);
    card.append(header, truncated, body);
    this.root.append(card);
    toggle.onclick = () => {
      if (!this.hasBody()) return;
      const expanded = !this.isOpen();
      this.props.expanded = expanded;
      this.render();
      this.emit("st-tool-toggle", { toolCallId: this.toolCallId ?? "", expanded });
    };
    return { card, toggle, chevron, glyph, name, summary, duration, durationLabel, durationText, tag, status, body, args, result, truncated };
  })();

  private state() { return normalizeToolCallStatus(this.props.status as ChatToolCallStatus | undefined); }
  private isOpen() { return (this.props.expanded as boolean | undefined) ?? this.state() !== "completed"; }
  private hasBody() { return stringifyChatPayload(this.args) !== undefined || stringifyChatPayload(this.result) !== undefined; }

  protected render() {
    const v = this.view;
    const status = this.state();
    const labels = { ...LABELS, ...this.labels };
    const open = this.isOpen() && this.hasBody();
    v.card.className = `st-chatToolCall st-chatToolCall--${status}`;
    v.card.dataset.status = status;
    if (this.toolCallId) v.card.dataset.toolCallId = this.toolCallId;
    else delete v.card.dataset.toolCallId;
    if (status === "running") v.card.setAttribute("aria-busy", "true");
    else v.card.removeAttribute("aria-busy");
    v.toggle.disabled = !this.hasBody();
    v.toggle.setAttribute("aria-expanded", String(open));
    v.chevron.hidden = !this.hasBody();
    v.chevron.classList.toggle("st-chatToolCall__chevron--open", open);
    setText(v.name, this.toolName ?? "");
    setText(v.summary, this.summary ?? "");
    v.summary.hidden = !this.summary;
    const duration = formatChatDuration(this.duration);
    v.duration.hidden = !duration;
    setText(v.durationLabel, labels.duration + ": ");
    setText(v.durationText, duration ?? "");
    v.tag.className = `st-tag st-tag--sm st-tag--${TOOL_CALL_STATUS_TONES[status]} st-chatToolCall__status`;
    setText(v.status, this.statusLabels?.[status] ?? DEFAULT_TOOL_CALL_STATUS_LABELS[status]);
    v.body.hidden = !open;
    for (const [part, label, value] of [[v.args, labels.args, this.args], [v.result, labels.result, this.result]] as const) {
      const text = stringifyChatPayload(value);
      part.hidden = text === undefined;
      setText(part.firstElementChild!, label);
      setText(part.querySelector("code")!, text ?? "");
    }
    v.truncated.hidden = !this.truncated;
    setText(v.truncated, labels.truncated);
  }
}
StChatToolCall.localState = ["expanded"];
properties(StChatToolCall, [
  "toolCallId", "toolName", "status", "summary", "args", "result", "duration", "expanded", "truncated",
  "statusLabels", "labels"
]);
