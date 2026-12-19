import type { ChatTerminalProperties } from "../../../../../components-svelte/src/lib/chat-code.js";
import { ChatCodeElement, h, icon, properties, setText } from "./base.js";

export interface ChatTerminalLabels {
  label: string; running: string; exit: string; showMore: string; showLess: string;
  copy: string; copied: string; truncated: string;
}
const LABELS: Record<"en" | "fr", ChatTerminalLabels> = {
  en: { label: "Terminal output", running: "Running", exit: "Exit", showMore: "Show more", showLess: "Show less",
    copy: "Copy output", copied: "Copied", truncated: "Earlier output truncated" },
  fr: { label: "Sortie du terminal", running: "En cours", exit: "Code", showMore: "Afficher plus",
    showLess: "Afficher moins", copy: "Copier la sortie", copied: "Copié", truncated: "Sortie tronquée" }
};

export interface StChatTerminalOutput extends ChatTerminalProperties { labels?: Partial<ChatTerminalLabels> }

/** Static output of one tool command. The interactive terminal lives in the workspace slot. */
export class StChatTerminalOutput extends ChatCodeElement {
  private copied = false;
  private readonly view = (() => {
    const figure = h("figure", "st-chatTerminal");
    const bar = h("figcaption", "st-chatTerminal__bar");
    const glyph = h("span", "st-chatTerminal__icon");
    glyph.append(icon("terminal", 14));
    const command = h("code", "st-chatTerminal__command");
    const meta = h("span", "st-chatTerminal__meta");
    const tag = h("span", "st-tag st-tag--sm");
    const tagLabel = h("span", "st-tag__label");
    tag.append(tagLabel);
    const copy = h("button", "st-button st-button--ghost st-button--sm st-chatTerminal__copy");
    copy.type = "button";
    meta.append(tag, copy);
    bar.append(glyph, command, meta);
    const truncated = h("p", "st-chatTerminal__truncated");
    const output = h("pre", "st-chatTerminal__output");
    output.id = "output";
    output.tabIndex = 0;
    output.append(h("code"));
    const more = h("div", "st-chatTerminal__more");
    const toggle = h("button", "st-chatTerminal__moreButton");
    toggle.type = "button";
    toggle.setAttribute("aria-controls", "output");
    more.append(toggle);
    figure.append(bar, truncated, output, more);
    this.root.append(figure);
    toggle.onclick = () => { this.props.expanded = !this.expanded; this.render(); };
    copy.onclick = async () => {
      const value = this.command ? `$ ${this.command}\n${this.output ?? ""}` : this.output ?? "";
      try { await navigator.clipboard.writeText(value); } catch { return; }
      this.copied = true;
      this.render();
      setTimeout(() => { this.copied = false; if (this.isConnected) this.render(); }, 1500);
    };
    return { figure, command, tag, tagLabel, copy, truncated, output, more, toggle };
  })();

  protected render() {
    const v = this.view;
    const labels = { ...LABELS[this.locale?.startsWith("fr") ? "fr" : "en"], ...this.labels };
    const lines = (this.output ?? "").replace(/\n$/, "").split("\n");
    const maxLines = this.maxLines ?? 12;
    const hidden = maxLines > 0 ? Math.max(0, lines.length - maxLines) : 0;
    const visible = hidden > 0 && !this.expanded ? lines.slice(0, maxLines) : lines;
    const exit = this.exitCode;
    const state = exit === null ? "none" : exit === undefined ? "running" : exit === 0 ? "success" : "failed";
    v.figure.className = `st-chatTerminal st-chatTerminal--${state}`;
    v.figure.dataset.state = state;
    v.figure.setAttribute("aria-label", labels.label);
    setText(v.command, this.command ? `$ ${this.command}` : labels.label);
    v.command.classList.toggle("st-chatTerminal__command--empty", !this.command);
    v.tag.hidden = state === "none";
    v.tag.className = `st-tag st-tag--sm st-tag--${state === "running" ? "info" : state === "success" ? "success" : "error"}`;
    setText(v.tagLabel, state === "running" ? labels.running : `${labels.exit} ${exit}`);
    v.copy.hidden = this.copyable === false;
    setText(v.copy, this.copied ? labels.copied : labels.copy);
    v.truncated.hidden = !this.truncated;
    setText(v.truncated, labels.truncated);
    setText(v.output.firstElementChild!, visible.join("\n"));
    v.more.hidden = hidden === 0;
    v.toggle.setAttribute("aria-expanded", String(Boolean(this.expanded)));
    setText(v.toggle, this.expanded ? labels.showLess : `${labels.showMore} (+${hidden})`);
  }
}
StChatTerminalOutput.localState = ["expanded"];
properties(StChatTerminalOutput, [
  "command", "output", "exitCode", "maxLines", "expanded", "truncated", "copyable", "locale", "labels"
]);
