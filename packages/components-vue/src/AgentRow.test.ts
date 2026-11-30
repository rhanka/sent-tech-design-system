import { mount } from "@vue/test-utils";
import { describe, expect, it, vi } from "vitest";
import AgentRow from "./AgentRow.vue";
import { mostSevereDecision } from "./agent-row-decision.js";

const row = (el: HTMLElement) =>
  el.classList.contains("st-agentRow") ? el : el.querySelector<HTMLElement>(".st-agentRow");
const mainButton = (el: HTMLElement) =>
  el.querySelector<HTMLButtonElement>(".st-agentRow__main");
const toggleButton = (el: HTMLElement) =>
  el.querySelector<HTMLButtonElement>(".st-agentRow__toggle");

describe("AgentRow", () => {
  it("renders status dot, role label and ellipsed name on one compact line", () => {
    const wrapper = mount(AgentRow, {
      props: { name: "opendb-d1", role: "conductor", status: "success" },
    });
    const el = wrapper.element as HTMLElement;
    expect(row(el)).toBeTruthy();
    expect(el.querySelector(".st-statusDot__dot--success")).toBeTruthy();
    expect(el.querySelector(".st-agentRow__role")?.textContent).toBe("conductor");
    expect(el.querySelector(".st-agentRow__name")?.textContent).toBe("opendb-d1");
  });

  it("defaults a missing role to « agent »", () => {
    const wrapper = mount(AgentRow, { props: { name: "opendb-d1" } });
    const el = wrapper.element as HTMLElement;
    expect(el.querySelector(".st-agentRow__role")?.textContent).toBe("agent");
  });

  it("renders the folded child counter as a circle badge with an accessible label", () => {
    const wrapper = mount(AgentRow, {
      props: { name: "opendb-d1", role: "conductor", childCount: 3 },
    });
    const el = wrapper.element as HTMLElement;
    const badge = el.querySelector<HTMLElement>(".st-agentRow__count");
    expect(badge).toBeTruthy();
    expect(badge?.classList.contains("st-badge--circle")).toBe(true);
    expect(badge?.textContent?.trim()).toBe("3");
    expect(badge?.getAttribute("aria-label")).toBe("3 sub-agents");
  });

  it("renders no counter badge when childCount is zero", () => {
    const wrapper = mount(AgentRow, {
      props: { name: "opendb-d1", childCount: 0 },
    });
    const el = wrapper.element as HTMLElement;
    expect(el.querySelector(".st-agentRow__count")).toBeNull();
  });

  it("renders a blocking decision as a red badge with a text label (never colour alone)", () => {
    const wrapper = mount(AgentRow, {
      props: { name: "opendb-d1", role: "conductor", decision: "blocking" },
    });
    const el = wrapper.element as HTMLElement;
    const badge = el.querySelector<HTMLElement>(".st-agentRow__decision");
    expect(badge?.textContent?.trim()).toBe("Bloquante");
    expect(badge?.classList.contains("st-badge--error")).toBe(true);
  });

  it("renders an awaited decision as a yellow badge with a text label", () => {
    const wrapper = mount(AgentRow, {
      props: { name: "relecture", role: "reviewer", decision: "awaiting" },
    });
    const el = wrapper.element as HTMLElement;
    const badge = el.querySelector<HTMLElement>(".st-agentRow__decision");
    expect(badge?.textContent?.trim()).toBe("Attendue");
    expect(badge?.classList.contains("st-badge--warning")).toBe(true);
  });

  it("renders no decision badge without a decision", () => {
    const wrapper = mount(AgentRow, { props: { name: "schema" } });
    const el = wrapper.element as HTMLElement;
    expect(el.querySelector(".st-agentRow__decision")).toBeNull();
  });

  it("bubbles the most severe child decision up (red over yellow)", () => {
    expect(mostSevereDecision(["awaiting", "blocking", "awaiting"])).toBe("blocking");
    expect(mostSevereDecision(["awaiting", null, undefined])).toBe("awaiting");
    expect(mostSevereDecision([null, undefined])).toBeNull();
    expect(mostSevereDecision([])).toBeNull();
  });

  it("renders a pin marker with an accessible name when pinned", () => {
    const wrapper = mount(AgentRow, {
      props: { name: "opendb-d1", pinned: true },
    });
    const el = wrapper.element as HTMLElement;
    const pin = el.querySelector<HTMLElement>(".st-agentRow__pin");
    expect(pin).toBeTruthy();
    expect(pin?.getAttribute("aria-label")).toBeTruthy();
    const plain = mount(AgentRow, { props: { name: "opendb-d1" } });
    expect(
      (plain.element as HTMLElement).querySelector(".st-agentRow__pin"),
    ).toBeNull();
  });

  it("keeps the chevron toggle separate from the name button (toggle is local, name activates)", async () => {
    const onToggle = vi.fn();
    const onActivate = vi.fn();
    const wrapper = mount(AgentRow, {
      props: { name: "opendb-d1", role: "conductor", onToggle, onActivate },
    });
    const el = wrapper.element as HTMLElement;
    const toggle = toggleButton(el);
    const main = mainButton(el);
    expect(toggle).toBeTruthy();
    expect(main).toBeTruthy();
    expect(toggle).not.toBe(main);
    expect(toggle?.getAttribute("aria-expanded")).toBe("false");

    await toggle!.click();
    expect(onToggle).toHaveBeenCalledWith(true);
    expect(onActivate).not.toHaveBeenCalled();
    expect(toggle?.getAttribute("aria-expanded")).toBe("true");

    await main!.click();
    expect(onActivate).toHaveBeenCalledTimes(1);
    expect(onToggle).toHaveBeenCalledTimes(1);
  });

  it("syncs expanded via update:expanded (parity with Svelte bindable)", async () => {
    const wrapper = mount(AgentRow, {
      props: { name: "opendb-d1", role: "conductor" },
    });
    const el = wrapper.element as HTMLElement;
    await toggleButton(el)!.click();
    expect(wrapper.emitted("toggle")).toEqual([[true]]);
    expect(wrapper.emitted("update:expanded")).toEqual([[true]]);
  });

  it("is keyboard accessible with two native tab stops", () => {
    const wrapper = mount(AgentRow, {
      props: { name: "opendb-d1", role: "conductor" },
    });
    const el = wrapper.element as HTMLElement;
    const buttons = [...el.querySelectorAll("button")];
    expect(buttons).toHaveLength(2);
    for (const button of buttons) {
      expect(button.getAttribute("type")).toBe("button");
      expect(button.hasAttribute("disabled")).toBe(false);
    }
    expect(toggleButton(el)?.getAttribute("aria-label")).toContain("opendb-d1");
  });

  it("keeps role and status readable with an 80-character session title", () => {
    const longName = "x".repeat(80);
    const wrapper = mount(AgentRow, {
      props: { name: longName, role: "conductor", status: "success" },
    });
    const el = wrapper.element as HTMLElement;
    expect(el.querySelector(".st-agentRow__role")?.textContent).toBe("conductor");
    expect(el.querySelector(".st-statusDot__dot--success")).toBeTruthy();
    expect(el.querySelector(".st-agentRow__name")?.textContent).toBe(longName);
  });

  it("renders no conversation action by default (chevron + name only)", () => {
    const wrapper = mount(AgentRow, {
      props: { name: "opendb-d1", role: "conductor" },
    });
    const el = wrapper.element as HTMLElement;
    expect(el.querySelector(".st-agentRow__conversation")).toBeNull();
    expect(el.querySelectorAll("button")).toHaveLength(2);
  });

  it("offers a third « Ouvrir la conversation » action separate from chevron and name", async () => {
    const onToggle = vi.fn();
    const onActivate = vi.fn();
    const onOpenConversation = vi.fn();
    const wrapper = mount(AgentRow, {
      props: {
        name: "opendb-d1",
        role: "conductor",
        onToggle,
        onActivate,
        onOpenConversation,
      },
    });
    const el = wrapper.element as HTMLElement;
    const buttons = [...el.querySelectorAll("button")];
    expect(buttons).toHaveLength(3);
    const conversation = el.querySelector<HTMLButtonElement>(
      ".st-agentRow__conversation",
    );
    expect(conversation).toBeTruthy();
    expect(conversation?.getAttribute("type")).toBe("button");
    expect(conversation?.getAttribute("aria-label")).toBe(
      "Ouvrir la conversation opendb-d1",
    );

    await conversation!.click();
    expect(onOpenConversation).toHaveBeenCalledTimes(1);
    expect(wrapper.emitted("openConversation")).toBeTruthy();
    expect(onToggle).not.toHaveBeenCalled();
    expect(onActivate).not.toHaveBeenCalled();
  });

  it("supports a custom conversation label and follows disabled", async () => {
    const onOpenConversation = vi.fn();
    const wrapper = mount(AgentRow, {
      props: {
        name: "opendb-d1",
        openConversationLabel: "Ouvrir la conversation (suivi)",
        onOpenConversation,
        disabled: true,
      },
    });
    const el = wrapper.element as HTMLElement;
    const conversation = el.querySelector<HTMLButtonElement>(
      ".st-agentRow__conversation",
    );
    expect(conversation?.getAttribute("aria-label")).toBe(
      "Ouvrir la conversation (suivi)",
    );
    expect(conversation?.hasAttribute("disabled")).toBe(true);
    await conversation!.click();
    expect(onOpenConversation).not.toHaveBeenCalled();
  });
});
