import type {
  ChatMessageBlock, ChatMessageProperties, ChatMessageRole
} from "../../../../../components-svelte/src/lib/chat-code.js";
import { ChatCodeElement, h, properties, reconcile, setText } from "./base.js";

// `role` shadows the ARIA reflection of HTMLElement once upgraded (no role attribute is written);
// its DOM typing stays `string | null`, so it is read through ChatMessageRole below. Before
// upgrade, `el.role = "user"` hits ARIAMixin and writes an attribute: connectedCallback adopts it.
export interface StChatMessage extends Omit<ChatMessageProperties, "id" | "role"> {}

const ROLES: readonly ChatMessageRole[] = ["user", "assistant", "system", "tool"];

const TAGS: Record<ChatMessageBlock["type"], string> = {
  text: "p", code: "pre", "tool-call": "st-chat-tool-call", permission: "st-chat-permission-request",
  terminal: "st-chat-terminal-output"
};

/** Stable key: explicit id, else the tool/approval identity, else the position. */
export function blockKey(block: ChatMessageBlock, index: number) {
  if (block.id) return "id:" + block.id;
  if (block.type === "tool-call") return "tool:" + block.toolCallId;
  if (block.type === "permission") return "permission:" + (block.approvalId ?? block.toolCallId);
  return `${block.type}:${index}`;
}

/** One turn. Blocks are updated in place so focus, expansion and drafts survive streaming. */
export class StChatMessage extends ChatCodeElement {
  private readonly view = (() => {
    const article = h("article", "st-chatMessage");
    const body = h("div", "st-chatMessage__body");
    const bubble = h("div", "st-chatMessage__bubble");
    const content = h("div", "st-chatMessage__content");
    const text = h("p", "st-chatMessage__text");
    const blocks = h("div", "st-chatMessage__blocks");
    const pulse = h("span", "st-chatMessage__pulse");
    pulse.setAttribute("aria-hidden", "true");
    content.append(text, blocks);
    bubble.append(content, pulse);
    body.append(bubble);
    article.append(body);
    this.root.append(article);
    return { article, text, blocks, pulse };
  })();

  override connectedCallback() {
    // A pre-upgrade `role` assignment went through ARIAMixin as an attribute, not an own
    // property: adopt a chat role as the property and drop the invalid ARIA role.
    const attr = this.getAttribute("role");
    if (!Object.hasOwn(this, "role") && attr !== null && (ROLES as readonly string[]).includes(attr)) {
      this.removeAttribute("role");
      this.props.role = attr;
    }
    super.connectedCallback();
  }

  protected render() {
    const v = this.view;
    const role = (this.props.role as ChatMessageRole | undefined) ?? "assistant";
    const status = this.status ?? "completed";
    v.article.className = ["st-chatMessage", `st-chatMessage--${role}`, `st-chatMessage--${status}`,
      this.variant === "code" ? "st-chatMessage--code" : ""].filter(Boolean).join(" ");
    Object.assign(v.article.dataset, { role, status, align: role === "user" ? "end" : "start", variant: this.variant ?? "bubble" });
    if (status === "processing") v.article.setAttribute("aria-live", "polite");
    else v.article.removeAttribute("aria-live");
    v.text.hidden = !this.content;
    setText(v.text, this.content ?? "");
    v.pulse.hidden = status !== "processing";
    const blocks = this.blocks ?? [];
    v.blocks.hidden = blocks.length === 0;
    reconcile(v.blocks, blocks, blockKey, (block) => TAGS[block.type], (block) => {
      if (block.type === "text") return h("p", "st-chatMessage__text");
      if (block.type === "code") {
        const pre = h("pre", "st-chatCode");
        pre.tabIndex = 0;
        pre.append(h("code"));
        return pre;
      }
      return document.createElement(TAGS[block.type]);
    }, (node, block) => {
      if (block.type === "text") setText(node, block.text);
      else if (block.type === "code") {
        if (block.language) node.dataset.language = block.language;
        else delete node.dataset.language;
        setText(node.firstElementChild!, block.code);
      } else {
        const { type: _type, id: _id, ...props } = block;
        (node as ChatCodeElement).replace(props);
      }
    });
  }
}
properties(StChatMessage, ["role", "status", "variant", "content", "blocks"]);
