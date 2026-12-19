import type {
  ChatMessageProperties, ChatThreadProperties
} from "../../../../../components-svelte/src/lib/chat-code.js";
import { ChatCodeElement, h, properties, reconcile, setText } from "./base.js";

export interface StChatThread extends Partial<ChatThreadProperties> {
  messages?: ChatMessageProperties[];
  newMessagesLabel?: string;
}

const TAIL = 24;

/**
 * Labelled log of keyed `st-chat-message` children. Follows the tail only while
 * the reader is at the bottom; otherwise offers a "New messages" action.
 * Light-DOM children are slotted after the rendered messages.
 */
export class StChatThread extends ChatCodeElement {
  private atTail = true;
  private observer: ResizeObserver | undefined;
  private readonly view = (() => {
    const log = h("section", "st-chatThread");
    log.setAttribute("role", "log");
    log.setAttribute("aria-live", "polite");
    log.setAttribute("aria-relevant", "additions text");
    const list = h("div", "st-chatThread__list");
    list.append(document.createElement("slot"));
    const jump = h("button", "st-button st-button--secondary st-button--sm st-chatThread__newMessages");
    jump.type = "button";
    jump.hidden = true;
    log.append(list);
    this.root.append(log, jump);
    log.addEventListener("scroll", () => {
      this.atTail = log.scrollHeight - log.scrollTop - log.clientHeight <= TAIL;
      if (this.atTail) jump.hidden = true;
    }, { passive: true });
    // An explicit request: it scrolls to the tail even when autoScroll is false.
    jump.onclick = () => {
      this.atTail = true;
      log.scrollTop = log.scrollHeight;
      jump.hidden = true;
    };
    return { log, list, jump };
  })();

  /** Scroll to the tail when following, else reveal the new-message action. */
  private follow() {
    const { log, jump } = this.view;
    if (this.autoScroll !== false && this.atTail) {
      log.scrollTop = log.scrollHeight;
      jump.hidden = true;
    } else if (log.scrollHeight - log.scrollTop - log.clientHeight > TAIL) {
      jump.hidden = false;
    }
  }

  override connectedCallback() {
    super.connectedCallback();
    if (typeof ResizeObserver !== "undefined" && !this.observer) {
      // Nested shadow content grows the list without any light-DOM mutation.
      this.observer = new ResizeObserver(() => this.follow());
      this.observer.observe(this.view.list);
    }
  }

  disconnectedCallback() { this.observer?.disconnect(); this.observer = undefined; }

  protected render() {
    const v = this.view;
    v.log.setAttribute("aria-label", this.label ?? "Conversation");
    setText(v.jump, this.newMessagesLabel ?? "New messages");
    reconcile(v.list, this.messages ?? [], (message) => message.id, () => "st-chat-message",
      () => document.createElement("st-chat-message"), (node, message) => {
        const { id, ...props } = message;
        node.id = id;
        (node as ChatCodeElement).replace(props);
      });
    this.follow();
  }
}
properties(StChatThread, ["label", "autoScroll", "messages", "newMessagesLabel"]);
