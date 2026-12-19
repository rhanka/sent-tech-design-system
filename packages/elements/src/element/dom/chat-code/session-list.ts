import {
  DEFAULT_SESSION_STATUS_LABELS, DEFAULT_SESSION_STATUS_TONES, formatRelativeTime,
  type ChatSession, type ChatSessionGroup, type ChatSessionListProperties
} from "../../../../../components-svelte/src/lib/chat-code.js";
import { ChatCodeElement, h, properties, reconcile, setText } from "./base.js";

export interface StChatSessionList extends ChatSessionListProperties { label?: string }

/** Grouped session navigation with a roving tab stop and controlled selection. */
export class StChatSessionList extends ChatCodeElement {
  private readonly nav = (() => {
    const nav = h("nav", "st-chatSessionList");
    this.root.append(nav);
    nav.addEventListener("keydown", (event) => {
      if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) return;
      const rows = this.rows().filter((row) => row.getAttribute("aria-disabled") !== "true");
      const index = rows.indexOf(this.root.activeElement as HTMLButtonElement);
      if (index === -1) return;
      event.preventDefault();
      const next = { ArrowDown: Math.min(rows.length - 1, index + 1), ArrowUp: Math.max(0, index - 1),
        Home: 0, End: rows.length - 1 }[event.key]!;
      rows[next]?.focus();
    });
    return nav;
  })();

  private rows() { return Array.from(this.nav.querySelectorAll<HTMLButtonElement>(".st-chatSessionList__item")); }

  private groupsOf(): ChatSessionGroup[] {
    return this.groups ?? (this.sessions ? [{ id: "all", label: "", sessions: this.sessions }] : []);
  }

  private select(id: string) {
    const session = this.groupsOf().flatMap((group) => group.sessions).find((entry) => entry.id === id);
    if (!session || session.disabled) return;
    if (!this.controlled) { this.props.activeId = id; this.render(); }
    this.emit("st-session-select", { id });
  }

  protected render() {
    const groups = this.groupsOf();
    const flat = groups.flatMap((group) => group.sessions);
    const tabStop = flat.find((s) => s.id === this.activeId && !s.disabled)?.id ?? flat.find((s) => !s.disabled)?.id;
    const rows = this.rows();
    const focused = this.root.activeElement as HTMLButtonElement | null;
    const focusIndex = focused ? rows.indexOf(focused) : -1;
    this.nav.setAttribute("aria-label", this.label ?? "Sessions");
    const empty = flat.length === 0;
    reconcile(this.nav, empty ? [] : groups, (group) => "group:" + group.id, () => "div", () => {
      const group = h("div", "st-chatSessionList__group");
      const heading = h("h3", "st-chatSessionList__groupHeading");
      heading.append(h("span", "st-statusDot__dot"), h("span", "st-chatSessionList__groupLabel"),
        h("span", "st-chatSessionList__groupDesc"));
      group.append(heading, h("ul", "st-chatSessionList__list"));
      return group;
    }, (node, group) => this.renderGroup(node, group, tabStop));
    let placeholder = this.nav.querySelector<HTMLElement>(".st-chatSessionList__empty");
    if (empty && !placeholder) this.nav.append(placeholder = h("div", "st-chatSessionList__empty"));
    if (placeholder) {
      placeholder.hidden = !empty;
      setText(placeholder, this.emptyLabel ?? "No session");
    }
    // A focused row that disappeared hands focus to the selected row, else the next available one.
    if (focused && focusIndex !== -1 && !focused.isConnected) {
      const next = this.rows().filter((row) => row.getAttribute("aria-disabled") !== "true");
      (next.find((row) => row.dataset.sessionId === this.activeId) ?? next[Math.min(focusIndex, next.length - 1)])?.focus();
    }
  }

  private renderGroup(node: HTMLElement, group: ChatSessionGroup, tabStop: string | undefined) {
    const heading = node.firstElementChild as HTMLElement;
    const [dot, label, desc] = Array.from(heading.children) as HTMLElement[];
    heading.id = "group-" + group.id;
    heading.hidden = !group.label;
    if (group.label) {
      node.setAttribute("role", "group");
      node.setAttribute("aria-labelledby", heading.id);
    } else {
      node.removeAttribute("role");
      node.removeAttribute("aria-labelledby");
    }
    dot!.hidden = !group.tone;
    dot!.className = `st-statusDot__dot st-statusDot__dot--${group.tone ?? "neutral"}`;
    setText(label!, group.label);
    desc!.hidden = !group.description;
    setText(desc!, group.description ?? "");
    reconcile(heading.nextElementSibling!, group.sessions, (session) => session.id, () => "li", (session) => {
      const item = h("li");
      const row = h("button", "st-chatSessionList__item");
      row.type = "button";
      row.onclick = () => this.select(row.dataset.sessionId ?? session.id);
      const meta = h("span", "st-chatSessionList__meta");
      const status = h("span", "st-statusDot");
      status.append(h("span", "st-statusDot__dot"), h("span", "st-statusDot__label"));
      meta.append(status, h("span", "st-chatSessionList__agent"), h("span", "st-chatSessionList__time"));
      row.append(h("span", "st-chatSessionList__title"), meta);
      item.append(row);
      return item;
    }, (item, session) => this.renderRow(item.firstElementChild as HTMLButtonElement, session, tabStop));
  }

  private renderRow(row: HTMLButtonElement, session: ChatSession, tabStop: string | undefined) {
    const active = session.id === this.activeId;
    row.dataset.sessionId = session.id;
    row.classList.toggle("st-chatSessionList__item--active", active);
    if (active) row.setAttribute("aria-current", "true");
    else row.removeAttribute("aria-current");
    if (session.disabled) row.setAttribute("aria-disabled", "true");
    else row.removeAttribute("aria-disabled");
    row.tabIndex = session.id === tabStop ? 0 : -1;
    const [title, meta] = Array.from(row.children) as HTMLElement[];
    setText(title!, session.title);
    const [status, agent, time] = Array.from(meta!.children) as HTMLElement[];
    const key = session.status;
    status!.hidden = !key;
    if (key) row.dataset.status = key;
    else delete row.dataset.status;
    const tone = key ? this.statusTones?.[key] ?? DEFAULT_SESSION_STATUS_TONES[key] ?? "neutral" : "neutral";
    status!.firstElementChild!.className = `st-statusDot__dot st-statusDot__dot--${tone}`
      + (key === "working" ? " st-statusDot__dot--pulse" : "");
    setText(status!.lastElementChild!, key ? this.statusLabels?.[key] ?? DEFAULT_SESSION_STATUS_LABELS[key] ?? key : "");
    agent!.hidden = !session.agent;
    setText(agent!, session.agent ? this.agentLabels?.[session.agent] ?? session.agent : "");
    const when = session.relativeTime ?? formatRelativeTime(session.updatedAt, this.locale);
    time!.hidden = !when;
    setText(time!, when ?? "");
  }
}
properties(StChatSessionList, [
  "groups", "sessions", "activeId", "controlled", "statusLabels", "statusTones", "agentLabels", "locale",
  "emptyLabel", "label"
]);
