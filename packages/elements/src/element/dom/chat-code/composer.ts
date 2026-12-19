import type { ChatComposerProperties } from "../../../../../components-svelte/src/lib/chat-code.js";
import { ChatCodeElement, h, properties, setText } from "./base.js";

export interface StChatComposer extends ChatComposerProperties { stopLabel?: string }

/**
 * Message composer. Enter sends, Shift+Enter inserts a newline and IME
 * composition never sends. `preserveWhitespace` keeps the literal draft.
 */
export class StChatComposer extends ChatCodeElement {
  private readonly view = (() => {
    const form = h("form", "st-chatComposer");
    form.noValidate = true;
    const body = h("div", "st-chatComposer__body");
    const shell = h("div", "st-chatComposer__inputShell");
    const input = h("textarea", "st-chatComposer__textarea");
    input.rows = 2;
    shell.append(input);
    const error = h("p", "st-chatComposer__error");
    error.id = "error";
    error.setAttribute("role", "alert");
    body.append(shell, error);
    const toolbar = h("div", "st-chatComposer__toolbar");
    const actions = h("div", "st-chatComposer__actions st-chatComposer__actions--right");
    const stop = h("button", "st-button st-button--danger st-button--md");
    stop.type = "button";
    const send = h("button", "st-button st-button--primary st-button--md");
    send.type = "submit";
    actions.append(stop, send);
    toolbar.append(h("div", "st-chatComposer__actions st-chatComposer__actions--left"), actions);
    form.append(body, toolbar);
    this.root.append(form);
    input.oninput = () => {
      this.props.value = input.value;
      this.update();
      this.emit("st-draft-change", { value: input.value });
    };
    input.onkeydown = (event) => {
      // keyCode 229 covers engines that end composition before keydown reports it.
      if (event.key !== "Enter" || event.shiftKey || event.isComposing || event.keyCode === 229) return;
      event.preventDefault();
      this.submit("keyboard");
    };
    form.onsubmit = (event) => { event.preventDefault(); this.submit("submit"); };
    stop.onclick = () => { if (this.busy && this.stoppable && !this.disabled) this.emit("st-stop", undefined); };
    return { input, error, stop, send };
  })();

  private message() {
    const value = this.view.input.value;
    return this.preserveWhitespace ? value : value.trim();
  }

  private sendable() { return !this.disabled && !this.busy && this.view.input.value.trim().length > 0; }

  private submit(source: "submit" | "keyboard") {
    if (!this.sendable()) return;
    const message = this.message();
    if (this.clearOnSubmit !== false) {
      this.props.value = "";
      this.view.input.value = "";
    }
    this.update();
    this.emit("st-submit", { message, source });
  }

  private update() { this.view.send.disabled = !this.sendable(); }

  protected render() {
    const v = this.view;
    const value = this.value ?? "";
    if (v.input.value !== value) v.input.value = value;
    v.input.disabled = Boolean(this.disabled);
    v.input.placeholder = this.placeholder ?? "";
    v.input.setAttribute("aria-label", this.inputAriaLabel ?? "Message");
    v.input.setAttribute("aria-busy", String(Boolean(this.busy)));
    v.error.hidden = !this.error;
    setText(v.error, this.error ?? "");
    if (this.error) v.input.setAttribute("aria-describedby", "error");
    else v.input.removeAttribute("aria-describedby");
    v.stop.hidden = !this.stoppable;
    v.stop.disabled = !this.busy || Boolean(this.disabled);
    setText(v.stop, this.stopLabel ?? "Stop");
    setText(v.send, this.sendLabel ?? "Send");
    this.update();
  }
}
properties(StChatComposer, [
  "value", "disabled", "busy", "placeholder", "inputAriaLabel", "sendLabel", "stopLabel", "stoppable",
  "clearOnSubmit", "preserveWhitespace", "error"
]);
