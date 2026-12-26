import { mount } from "@vue/test-utils";
import { describe, expect, it, vi } from "vitest";
import ScopePanel from "./ScopePanel.vue";

const portfolioScope = { kind: "portfolio", id: "infra", label: "SENT-tech infra" } as const;
const workspaceScope = { kind: "workspace", id: "opendb", label: "opendb" } as const;

const decisions = [
  { id: "d1", title: "Valider l’index", severity: "blocking" },
  { id: "d2", title: "Choisir le libellé", severity: "awaiting" },
];

const tracking = [
  { id: "t1", title: "Construire l’index", state: "En cours" },
  { id: "t2", title: "Relire le schéma", state: "En attente" },
];

describe("ScopePanel", () => {
  it("renders the Décisions / Tracking tabs filtered by the selected scope", () => {
    const wrapper = mount(ScopePanel, {
      props: {
        scope: { ...workspaceScope },
        activeTab: "decisions",
        decisions: [...decisions],
        tracking: [...tracking],
      },
    });
    const el = wrapper.element as HTMLElement;
    expect(
      el.classList.contains("st-scopePanel") || el.querySelector(".st-scopePanel"),
    ).toBeTruthy();
    expect(el.querySelector(".st-scopePanel__scope")?.textContent).toContain("opendb");
    const tabs = [...el.querySelectorAll('[role="tab"]')].map((tab) =>
      tab.textContent?.trim(),
    );
    expect(tabs).toEqual(["Décisions", "Tracking"]);
    expect(el.querySelector(".st-scopePanel__decision")?.textContent).toContain(
      "Valider l’index",
    );
  });

  it("is CONTROLLED on the active tab: a tab click notifies without switching internally", async () => {
    const onTabChange = vi.fn();
    const wrapper = mount(ScopePanel, {
      props: {
        scope: { ...workspaceScope },
        activeTab: "decisions",
        decisions: [...decisions],
        tracking: [...tracking],
        onTabChange,
      },
    });
    const el = wrapper.element as HTMLElement;
    const trackingTab = [...el.querySelectorAll('[role="tab"]')].find(
      (tab) => tab.textContent?.trim() === "Tracking",
    );
    await (trackingTab as HTMLElement).click();
    expect(onTabChange).toHaveBeenCalledWith("tracking");
    // Still on Décisions until the parent passes the new prop (drawer stays
    // on the Decisions list of the same scope after an answer on phone).
    expect(
      el.querySelector('[role="tab"][aria-selected="true"]')?.textContent,
    ).toContain("Décisions");
    expect(el.querySelector(".st-scopePanel__decision")).toBeTruthy();

    await wrapper.setProps({
      scope: { ...workspaceScope },
      activeTab: "tracking",
      decisions: [...decisions],
      tracking: [...tracking],
    });
    expect(
      (wrapper.element as HTMLElement).querySelector(
        '[role="tab"][aria-selected="true"]',
      )?.textContent,
    ).toContain("Tracking");
    expect(
      (wrapper.element as HTMLElement).querySelector(".st-scopePanel__track")
        ?.textContent,
    ).toContain("Construire l’index");
  });

  it("is CONTROLLED on the active scope: a new scope prop updates header and lists", async () => {
    const wrapper = mount(ScopePanel, {
      props: {
        scope: { ...workspaceScope },
        activeTab: "decisions",
        decisions: [...decisions],
        tracking: [...tracking],
      },
    });
    expect(
      (wrapper.element as HTMLElement).querySelector(".st-scopePanel__scope")
        ?.textContent,
    ).toContain("opendb");
    await wrapper.setProps({
      scope: { ...portfolioScope },
      activeTab: "decisions",
      decisions: [{ id: "d9", title: "Arbitrer le périmètre", severity: "awaiting" }],
      tracking: [],
    });
    const el = wrapper.element as HTMLElement;
    expect(el.querySelector(".st-scopePanel__scope")?.textContent).toContain(
      "SENT-tech infra",
    );
    expect(el.querySelector(".st-scopePanel__decision")?.textContent).toContain(
      "Arbitrer le périmètre",
    );
  });

  it("keeps an empty list distinct from an unavailable source (« Indisponible »)", () => {
    const empty = mount(ScopePanel, {
      props: {
        scope: { ...workspaceScope },
        activeTab: "decisions",
        decisions: [],
        tracking: [],
      },
    });
    const emptyEl = empty.element as HTMLElement;
    expect(emptyEl.querySelector(".st-scopePanel__empty")).toBeTruthy();
    expect(emptyEl.querySelector(".st-scopePanel__empty")?.textContent).not.toContain(
      "Indisponible",
    );

    const down = mount(ScopePanel, {
      props: {
        scope: { ...workspaceScope },
        activeTab: "decisions",
        decisions: [],
        tracking: [],
        sourceState: "unavailable",
      },
    });
    const downEl = down.element as HTMLElement;
    expect(downEl.querySelector(".st-scopePanel__unavailable")?.textContent).toContain(
      "Indisponible",
    );
    expect(downEl.querySelector(".st-scopePanel__empty")).toBeNull();
  });

  it("puts one named dot at the start of each decision row", () => {
    const wrapper = mount(ScopePanel, {
      props: {
        scope: workspaceScope,
        activeTab: "decisions",
        decisions: [...decisions, { id: "d3", title: "Valider le lancement", severity: "halted" }],
        decisionLabels: { awaiting: "Awaiting decision" }
      }
    });
    const container = wrapper.element as HTMLElement;
    const rows = [...container.querySelectorAll(".st-scopePanel__decision")];
    expect(rows).toHaveLength(3);
    expect(rows.map((row) => {
      const signs = row.querySelectorAll(".st-paneSign");
      expect(signs).toHaveLength(1);
      const sign = signs[0];
      expect(sign).toBe(row.firstElementChild);
      expect(sign.getAttribute("role")).toBe("img");
      expect(sign.textContent?.trim()).toBe("●");
      expect(row.textContent).not.toMatch(/bloquante|tout bloqué|partielle|attendue|attente|awaiting decision/i);
      expect(sign.getAttribute("title")).toBe(sign.getAttribute("aria-label"));
      return sign.getAttribute("aria-label");
    })).toEqual(["Partielle", "Awaiting decision", "Tout bloqué"]);
  });

  it("answers a decision directly or opens its full dossier", async () => {
    const onAnswer = vi.fn();
    const onOpenDossier = vi.fn();
    const wrapper = mount(ScopePanel, {
      props: {
        scope: { ...workspaceScope },
        activeTab: "decisions",
        decisions: [...decisions],
        tracking: [],
        onAnswer,
        onOpenDossier,
      },
    });
    const el = wrapper.element as HTMLElement;
    const rows = [...el.querySelectorAll(".st-scopePanel__decision")];
    expect(rows).toHaveLength(2);
    await (rows[0].querySelector(".st-scopePanel__answer") as HTMLElement).click();
    expect(onAnswer).toHaveBeenCalledWith("d1");
    expect(onOpenDossier).not.toHaveBeenCalled();
    await (rows[1].querySelector(".st-scopePanel__dossier") as HTMLElement).click();
    expect(onOpenDossier).toHaveBeenCalledWith("d2");
  });

  it("renders tracking titles with their states and stays keyboard accessible", () => {
    const wrapper = mount(ScopePanel, {
      props: {
        scope: { ...workspaceScope },
        activeTab: "tracking",
        decisions: [...decisions],
        tracking: [...tracking],
      },
    });
    const el = wrapper.element as HTMLElement;
    const tracks = [...el.querySelectorAll(".st-scopePanel__track")];
    expect(tracks).toHaveLength(2);
    expect(tracks[0].textContent).toContain("Construire l’index");
    expect(tracks[0].textContent).toContain("En cours");
    for (const actionable of el.querySelectorAll(
      ".st-scopePanel__answer, .st-scopePanel__dossier, [role='tab']",
    )) {
      expect(actionable.tagName.toLowerCase()).toBe("button");
    }
  });

  it("names each answer/dossier action with its decision title", () => {
    const wrapper = mount(ScopePanel, {
      props: {
        scope: { ...workspaceScope },
        activeTab: "decisions",
        decisions: [...decisions],
        tracking: [],
      },
    });
    const el = wrapper.element as HTMLElement;
    const answers = [...el.querySelectorAll(".st-scopePanel__answer")];
    expect(answers).toHaveLength(2);
    expect(answers[0].getAttribute("aria-label")).toBe(
      "Répondre à « Valider l’index »",
    );
    expect(answers[1].getAttribute("aria-label")).toBe(
      "Répondre à « Choisir le libellé »",
    );
    const dossiers = [...el.querySelectorAll(".st-scopePanel__dossier")];
    expect(dossiers).toHaveLength(2);
    expect(dossiers[0].getAttribute("aria-label")).toBe(
      "Ouvrir le dossier « Valider l’index »",
    );
  });

  it("keeps focus on the Decisions list of the same scope after an answer (next pending decision)", async () => {
    const onAnswer = vi.fn();
    const wrapper = mount(ScopePanel, {
      attachTo: document.body,
      props: {
        scope: { ...workspaceScope },
        activeTab: "decisions",
        decisions: [...decisions],
        tracking: [],
        onAnswer,
      },
    });
    const firstAnswer = wrapper.element.querySelector(
      ".st-scopePanel__answer",
    ) as HTMLElement;
    await firstAnswer.click();
    expect(onAnswer).toHaveBeenCalledWith("d1");

    // The host refreshes the same scope without switching tab: the settled
    // decision is gone, the next pending one takes focus.
    await wrapper.setProps({
      scope: { ...workspaceScope },
      activeTab: "decisions",
      decisions: [decisions[1]],
      tracking: [],
    });
    const el = wrapper.element as HTMLElement;
    const remaining = el.querySelector(
      ".st-scopePanel__answer",
    ) as HTMLElement;
    expect(remaining?.getAttribute("aria-label")).toBe(
      "Répondre à « Choisir le libellé »",
    );
    expect(document.activeElement).toBe(remaining);
    expect(
      el.querySelector('[role="tab"][aria-selected="true"]')?.textContent,
    ).toContain("Décisions");
    wrapper.unmount();
  });

  it("moves focus on an in-place decisions mutation like Svelte (content-tracked)", async () => {
    const { ref, nextTick } = await import("vue");
    const onAnswer = vi.fn();
    // Reactive host list, same identity throughout (in-place settle).
    const live = ref([...decisions]);
    const wrapper = mount(ScopePanel, {
      attachTo: document.body,
      props: {
        scope: { ...workspaceScope },
        activeTab: "decisions",
        decisions: live.value,
        tracking: [],
        onAnswer,
      },
    });
    const firstAnswer = wrapper.element.querySelector(
      ".st-scopePanel__answer",
    ) as HTMLElement;
    await firstAnswer.click();
    expect(onAnswer).toHaveBeenCalledWith("d1");

    // Same array identity, settled decision removed in place.
    live.value.splice(0, 1);
    await nextTick();
    const el = wrapper.element as HTMLElement;
    const remaining = el.querySelector(
      ".st-scopePanel__answer",
    ) as HTMLElement;
    expect(remaining?.getAttribute("aria-label")).toBe(
      "Répondre à « Choisir le libellé »",
    );
    expect(document.activeElement).toBe(remaining);
    wrapper.unmount();
  });

  it("moves focus to the decisions list heading when the last decision settles", async () => {
    const onAnswer = vi.fn();
    const wrapper = mount(ScopePanel, {
      attachTo: document.body,
      props: {
        scope: { ...workspaceScope },
        activeTab: "decisions",
        decisions: [decisions[1]],
        tracking: [],
        onAnswer,
      },
    });
    const lastAnswer = wrapper.element.querySelector(
      ".st-scopePanel__answer",
    ) as HTMLElement;
    await lastAnswer.click();
    expect(onAnswer).toHaveBeenCalledWith("d2");

    await wrapper.setProps({
      scope: { ...workspaceScope },
      activeTab: "decisions",
      decisions: [],
      tracking: [],
    });
    const el = wrapper.element as HTMLElement;
    const heading = el.querySelector(".st-scopePanel__listTitle") as HTMLElement;
    expect(heading?.textContent).toContain("Décisions");
    expect(document.activeElement).toBe(heading);
    expect(el.querySelector(".st-scopePanel__empty")).toBeTruthy();
    wrapper.unmount();
  });
});
