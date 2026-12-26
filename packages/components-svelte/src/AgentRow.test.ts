import { fireEvent, render } from "@testing-library/svelte";
import { describe, expect, it, vi } from "vitest";
import AgentRow, { mostSevereDecision } from "./lib/AgentRow.svelte";

const row = (container: HTMLElement) =>
  container.querySelector<HTMLElement>(".st-agentRow");
const mainButton = (container: HTMLElement) =>
  container.querySelector<HTMLButtonElement>(".st-agentRow__main");
const toggleButton = (container: HTMLElement) =>
  container.querySelector<HTMLButtonElement>(".st-agentRow__toggle");

describe("AgentRow", () => {
  it("renders the activity sign, role label and ellipsed name on one compact line", () => {
    const { container } = render(AgentRow, {
      props: { name: "opendb-d1", role: "conductor", status: "success" }
    });
    expect(row(container)).toBeTruthy();
    expect(
      container.querySelector(".st-paneSign[data-sign=success]")
    ).toBeTruthy();
    expect(
      container.querySelector(".st-agentRow__role")?.textContent
    ).toBe("conductor");
    const name = container.querySelector(".st-agentRow__name");
    expect(name?.textContent).toBe("opendb-d1");
  });

  it("defaults a missing role to « agent »", () => {
    const { container } = render(AgentRow, { props: { name: "opendb-d1" } });
    expect(
      container.querySelector(".st-agentRow__role")?.textContent
    ).toBe("agent");
  });

  it("renders the folded child counter as a circle badge with an accessible label", () => {
    const { container } = render(AgentRow, {
      props: { name: "opendb-d1", role: "conductor", childCount: 3 }
    });
    const badge = container.querySelector<HTMLElement>(
      ".st-agentRow__count"
    );
    expect(badge).toBeTruthy();
    expect(badge?.classList.contains("st-badge--circle")).toBe(true);
    expect(badge?.textContent?.trim()).toBe("3");
    expect(badge?.getAttribute("aria-label")).toBe("3 sub-agents");
  });

  it("renders no counter badge when childCount is zero", () => {
    const { container } = render(AgentRow, {
      props: { name: "opendb-d1", childCount: 0 }
    });
    expect(container.querySelector(".st-agentRow__count")).toBeNull();
  });

  it.each([
    ["halted", "Tout bloqué"] as const,
    ["blocking", "Partielle"] as const,
    ["awaiting", "Attendue"] as const
  ])("uses one decision sign for %s and omits severity text", (decision, label) => {
    const { container } = render(AgentRow, { props: { name: "Session", status: "success", decision } });
    const signs = container.querySelectorAll(".st-paneSign");
    expect(signs).toHaveLength(1);
    const sign = signs[0];
    expect(sign).toBe(mainButton(container)?.firstElementChild);
    expect(sign.getAttribute("data-sign")).toBe(decision);
    expect(sign.getAttribute("role")).toBe("img");
    expect(sign.getAttribute("aria-label")).toBe(label);
    expect(sign.getAttribute("title")).toBe(label);
    expect(sign.textContent?.trim()).toBe("●");
    expect(container.textContent).not.toMatch(/bloquante|tout bloqué|partielle|attendue|attente/i);
  });

  it.each([
    ["success", "▶", "En cours"] as const,
    ["neutral", "○", "Inactif"] as const,
    ["info", "◐", "En attente"] as const,
    ["warning", "■", "En pause"] as const,
    ["error", "✖", "Bloqué ou en échec"] as const
  ])("maps activity %s to a single named glyph", (status, glyph, label) => {
    const { container } = render(AgentRow, { props: { name: "Session", status } });
    const signs = container.querySelectorAll(".st-paneSign");
    expect(signs).toHaveLength(1);
    expect(signs[0].textContent?.trim()).toBe(glyph);
    expect(signs[0].getAttribute("aria-label")).toBe(label);
    expect(signs[0].getAttribute("title")).toBe(label);
  });

  it("uses the localized label for the displayed sign", () => {
    const { container } = render(AgentRow, { props: {
      name: "Session", decision: "halted", status: "success",
      signLabels: { halted: "All work halted", success: "Running" }
    } });
    const sign = container.querySelector(".st-paneSign");
    expect(sign?.getAttribute("aria-label")).toBe("All work halted");
    expect(sign?.getAttribute("title")).toBe("All work halted");
    expect(container.textContent).not.toContain("All work halted");
  });

  it("bubbles the most severe child decision up (red, orange, yellow)", () => {
    expect(mostSevereDecision(["blocking", "halted", "awaiting"])).toBe("halted");
    expect(mostSevereDecision(["awaiting", "blocking", "awaiting"])).toBe(
      "blocking"
    );
    expect(mostSevereDecision(["awaiting", null, undefined])).toBe(
      "awaiting"
    );
    expect(mostSevereDecision([null, undefined])).toBeNull();
    expect(mostSevereDecision([])).toBeNull();
  });

  it("renders a pin marker with an accessible name when pinned", () => {
    const { container } = render(AgentRow, {
      props: { name: "opendb-d1", pinned: true }
    });
    const pin = container.querySelector<HTMLElement>(".st-agentRow__pin");
    expect(pin).toBeTruthy();
    expect(pin?.getAttribute("aria-label")).toBeTruthy();
    const { container: plain } = render(AgentRow, {
      props: { name: "opendb-d1" }
    });
    expect(plain.querySelector(".st-agentRow__pin")).toBeNull();
  });

  it("keeps the chevron toggle separate from the name button (toggle is local, name activates)", async () => {
    const onToggle = vi.fn();
    const onActivate = vi.fn();
    const { container } = render(AgentRow, {
      props: { name: "opendb-d1", role: "conductor", onToggle, onActivate }
    });
    const toggle = toggleButton(container);
    const main = mainButton(container);
    expect(toggle).toBeTruthy();
    expect(main).toBeTruthy();
    expect(toggle).not.toBe(main);
    expect(toggle?.getAttribute("aria-expanded")).toBe("false");

    await fireEvent.click(toggle!);
    expect(onToggle).toHaveBeenCalledWith(true);
    expect(onActivate).not.toHaveBeenCalled();
    expect(toggle?.getAttribute("aria-expanded")).toBe("true");

    await fireEvent.click(main!);
    expect(onActivate).toHaveBeenCalledTimes(1);
    expect(onToggle).toHaveBeenCalledTimes(1);
  });

  it("is keyboard accessible with two native tab stops", () => {
    const { container } = render(AgentRow, {
      props: { name: "opendb-d1", role: "conductor" }
    });
    const buttons = [...container.querySelectorAll("button")];
    expect(buttons).toHaveLength(2);
    for (const button of buttons) {
      expect(button.getAttribute("type")).toBe("button");
      expect(button.hasAttribute("disabled")).toBe(false);
    }
    expect(toggleButton(container)?.getAttribute("aria-label")).toContain(
      "opendb-d1"
    );
  });

  it("keeps role and status readable with an 80-character session title", () => {
    const longName = "x".repeat(80);
    const { container } = render(AgentRow, {
      props: { name: longName, role: "conductor", status: "success" }
    });
    expect(
      container.querySelector(".st-agentRow__role")?.textContent
    ).toBe("conductor");
    expect(
      container.querySelector(".st-paneSign[data-sign=success]")
    ).toBeTruthy();
    expect(
      container.querySelector(".st-agentRow__name")?.textContent
    ).toBe(longName);
  });

  it("renders no conversation action by default (chevron + name only)", () => {
    const { container } = render(AgentRow, {
      props: { name: "opendb-d1", role: "conductor" }
    });
    expect(
      container.querySelector(".st-agentRow__conversation")
    ).toBeNull();
    expect(container.querySelectorAll("button")).toHaveLength(2);
  });

  it("offers a third « Ouvrir la conversation » action separate from chevron and name", async () => {
    const onToggle = vi.fn();
    const onActivate = vi.fn();
    const onOpenConversation = vi.fn();
    const { container } = render(AgentRow, {
      props: {
        name: "opendb-d1",
        role: "conductor",
        onToggle,
        onActivate,
        onOpenConversation
      }
    });
    const buttons = [...container.querySelectorAll("button")];
    expect(buttons).toHaveLength(3);
    const conversation =
      container.querySelector<HTMLButtonElement>(
        ".st-agentRow__conversation"
      );
    expect(conversation).toBeTruthy();
    expect(conversation?.getAttribute("type")).toBe("button");
    expect(conversation?.getAttribute("aria-label")).toBe(
      "Ouvrir la conversation opendb-d1"
    );

    await fireEvent.click(conversation!);
    expect(onOpenConversation).toHaveBeenCalledTimes(1);
    expect(onToggle).not.toHaveBeenCalled();
    expect(onActivate).not.toHaveBeenCalled();
  });

  it("supports a custom conversation label and follows disabled", async () => {
    const onOpenConversation = vi.fn();
    const { container } = render(AgentRow, {
      props: {
        name: "opendb-d1",
        openConversationLabel: "Ouvrir la conversation (suivi)",
        onOpenConversation,
        disabled: true
      }
    });
    const conversation =
      container.querySelector<HTMLButtonElement>(
        ".st-agentRow__conversation"
      );
    expect(conversation?.getAttribute("aria-label")).toBe(
      "Ouvrir la conversation (suivi)"
    );
    expect(conversation?.hasAttribute("disabled")).toBe(true);
    await fireEvent.click(conversation!);
    expect(onOpenConversation).not.toHaveBeenCalled();
  });
});
