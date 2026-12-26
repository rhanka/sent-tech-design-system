import { fireEvent, render } from "@testing-library/svelte";
import { tick } from "svelte";
import { describe, expect, it, vi } from "vitest";
import ScopePanel from "./lib/ScopePanel.svelte";

const portfolioScope = { kind: "portfolio", id: "infra", label: "SENT-tech infra" } as const;
const workspaceScope = { kind: "workspace", id: "opendb", label: "opendb" } as const;

const decisions = [
  { id: "d1", title: "Valider l’index", severity: "blocking" },
  { id: "d2", title: "Choisir le libellé", severity: "awaiting" }
] as const;

const tracking = [
  { id: "t1", title: "Construire l’index", state: "En cours" },
  { id: "t2", title: "Relire le schéma", state: "En attente" }
] as const;

describe("ScopePanel", () => {
  it("renders the Décisions / Tracking tabs filtered by the selected scope", () => {
    const { container } = render(ScopePanel, {
      props: {
        scope: workspaceScope,
        activeTab: "decisions",
        decisions: [...decisions],
        tracking: [...tracking]
      }
    });
    expect(container.querySelector(".st-scopePanel")).toBeTruthy();
    expect(container.querySelector(".st-scopePanel__scope")?.textContent).toContain(
      "opendb"
    );
    const tabs = [...container.querySelectorAll('[role="tab"]')].map((tab) =>
      tab.textContent?.trim()
    );
    expect(tabs).toEqual(["Décisions", "Tracking"]);
    expect(container.querySelector(".st-scopePanel__decision")?.textContent).toContain(
      "Valider l’index"
    );
  });

  it("is CONTROLLED on the active tab: a tab click notifies without switching internally", async () => {
    const onTabChange = vi.fn();
    const { container, rerender } = render(ScopePanel, {
      props: {
        scope: workspaceScope,
        activeTab: "decisions",
        decisions: [...decisions],
        tracking: [...tracking],
        onTabChange
      }
    });
    const trackingTab = [...container.querySelectorAll('[role="tab"]')].find(
      (tab) => tab.textContent?.trim() === "Tracking"
    );
    await fireEvent.click(trackingTab!);
    expect(onTabChange).toHaveBeenCalledWith("tracking");
    // Still on Décisions until the parent passes the new prop (drawer stays
    // on the Decisions list of the same scope after an answer on phone).
    expect(
      container.querySelector('[role="tab"][aria-selected="true"]')?.textContent
    ).toContain("Décisions");
    expect(
      container.querySelector(".st-scopePanel__decision")
    ).toBeTruthy();

    await rerender({
      scope: workspaceScope,
      activeTab: "tracking",
      decisions: [...decisions],
      tracking: [...tracking],
      onTabChange
    });
    expect(
      container.querySelector('[role="tab"][aria-selected="true"]')?.textContent
    ).toContain("Tracking");
    expect(container.querySelector(".st-scopePanel__track")?.textContent).toContain(
      "Construire l’index"
    );
  });

  it("is CONTROLLED on the active scope: a new scope prop updates header and lists", async () => {
    const { container, rerender } = render(ScopePanel, {
      props: {
        scope: workspaceScope,
        activeTab: "decisions",
        decisions: [...decisions],
        tracking: [...tracking]
      }
    });
    expect(container.querySelector(".st-scopePanel__scope")?.textContent).toContain(
      "opendb"
    );
    await rerender({
      scope: portfolioScope,
      activeTab: "decisions",
      decisions: [{ id: "d9", title: "Arbitrer le périmètre", severity: "awaiting" }],
      tracking: []
    });
    expect(container.querySelector(".st-scopePanel__scope")?.textContent).toContain(
      "SENT-tech infra"
    );
    expect(container.querySelector(".st-scopePanel__decision")?.textContent).toContain(
      "Arbitrer le périmètre"
    );
  });

  it("keeps an empty list distinct from an unavailable source (« Indisponible »)", () => {
    const { container: empty } = render(ScopePanel, {
      props: {
        scope: workspaceScope,
        activeTab: "decisions",
        decisions: [],
        tracking: []
      }
    });
    expect(empty.querySelector(".st-scopePanel__empty")).toBeTruthy();
    expect(empty.querySelector(".st-scopePanel__empty")?.textContent).not.toContain(
      "Indisponible"
    );

    const { container: down } = render(ScopePanel, {
      props: {
        scope: workspaceScope,
        activeTab: "decisions",
        decisions: [],
        tracking: [],
        sourceState: "unavailable"
      }
    });
    expect(down.querySelector(".st-scopePanel__unavailable")?.textContent).toContain(
      "Indisponible"
    );
    expect(down.querySelector(".st-scopePanel__empty")).toBeNull();
  });

  it("puts one named dot at the start of each decision row", () => {
    const { container } = render(ScopePanel, {
      props: {
        scope: workspaceScope,
        activeTab: "decisions",
        decisions: [...decisions, { id: "d3", title: "Valider le lancement", severity: "halted" }],
        decisionLabels: { awaiting: "Awaiting decision" }
      }
    });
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
    const { container } = render(ScopePanel, {
      props: {
        scope: workspaceScope,
        activeTab: "decisions",
        decisions: [...decisions],
        tracking: [],
        onAnswer,
        onOpenDossier
      }
    });
    const rows = [...container.querySelectorAll(".st-scopePanel__decision")];
    expect(rows).toHaveLength(2);
    await fireEvent.click(rows[0].querySelector(".st-scopePanel__answer")!);
    expect(onAnswer).toHaveBeenCalledWith("d1");
    expect(onOpenDossier).not.toHaveBeenCalled();
    await fireEvent.click(rows[1].querySelector(".st-scopePanel__dossier")!);
    expect(onOpenDossier).toHaveBeenCalledWith("d2");
  });

  it("renders tracking titles with their states and stays keyboard accessible", () => {
    const { container } = render(ScopePanel, {
      props: {
        scope: workspaceScope,
        activeTab: "tracking",
        decisions: [...decisions],
        tracking: [...tracking]
      }
    });
    const tracks = [...container.querySelectorAll(".st-scopePanel__track")];
    expect(tracks).toHaveLength(2);
    expect(tracks[0].textContent).toContain("Construire l’index");
    expect(tracks[0].textContent).toContain("En cours");
    for (const actionable of container.querySelectorAll(
      ".st-scopePanel__answer, .st-scopePanel__dossier, [role='tab']"
    )) {
      expect(actionable.tagName.toLowerCase()).toBe("button");
    }
  });

  it("names each answer/dossier action with its decision title", () => {
    const { container } = render(ScopePanel, {
      props: {
        scope: workspaceScope,
        activeTab: "decisions",
        decisions: [...decisions],
        tracking: []
      }
    });
    const answers = [
      ...container.querySelectorAll(".st-scopePanel__answer")
    ];
    expect(answers).toHaveLength(2);
    expect(answers[0].getAttribute("aria-label")).toBe(
      "Répondre à « Valider l’index »"
    );
    expect(answers[1].getAttribute("aria-label")).toBe(
      "Répondre à « Choisir le libellé »"
    );
    const dossiers = [
      ...container.querySelectorAll(".st-scopePanel__dossier")
    ];
    expect(dossiers).toHaveLength(2);
    expect(dossiers[0].getAttribute("aria-label")).toBe(
      "Ouvrir le dossier « Valider l’index »"
    );
  });

  it("keeps focus on the Decisions list of the same scope after an answer (next pending decision)", async () => {
    const onAnswer = vi.fn();
    const { container, rerender } = render(ScopePanel, {
      props: {
        scope: workspaceScope,
        activeTab: "decisions",
        decisions: [...decisions],
        tracking: [],
        onAnswer
      }
    });
    const firstAnswer = container.querySelectorAll(
      ".st-scopePanel__answer"
    )[0] as HTMLElement;
    await fireEvent.click(firstAnswer);
    expect(onAnswer).toHaveBeenCalledWith("d1");

    // The host refreshes the same scope without switching tab: the settled
    // decision is gone, the next pending one takes focus.
    await rerender({
      scope: workspaceScope,
      activeTab: "decisions",
      decisions: [decisions[1]],
      tracking: [],
      onAnswer
    });
    await tick();
    const remaining = container.querySelector(
      ".st-scopePanel__answer"
    ) as HTMLElement;
    expect(remaining?.getAttribute("aria-label")).toBe(
      "Répondre à « Choisir le libellé »"
    );
    expect(document.activeElement).toBe(remaining);
    expect(
      container.querySelector('[role="tab"][aria-selected="true"]')?.textContent
    ).toContain("Décisions");
  });

  it("moves focus to the decisions list heading when the last decision settles", async () => {
    const onAnswer = vi.fn();
    const { container, rerender } = render(ScopePanel, {
      props: {
        scope: workspaceScope,
        activeTab: "decisions",
        decisions: [decisions[1]],
        tracking: [],
        onAnswer
      }
    });
    const lastAnswer = container.querySelector(
      ".st-scopePanel__answer"
    ) as HTMLElement;
    await fireEvent.click(lastAnswer);
    expect(onAnswer).toHaveBeenCalledWith("d2");

    await rerender({
      scope: workspaceScope,
      activeTab: "decisions",
      decisions: [],
      tracking: [],
      onAnswer
    });
    await tick();
    const heading = container.querySelector(
      ".st-scopePanel__listTitle"
    ) as HTMLElement;
    expect(heading?.textContent).toContain("Décisions");
    expect(document.activeElement).toBe(heading);
    expect(container.querySelector(".st-scopePanel__empty")).toBeTruthy();
  });
});
