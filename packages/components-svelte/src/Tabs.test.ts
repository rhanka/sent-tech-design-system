import { fireEvent, render } from "@testing-library/svelte";
import { describe, expect, it, vi } from "vitest";
import Tabs from "./lib/Tabs.svelte";

// Mirrors the existing docs demos that pass `activeValue` as the initial tab
// without opting into control (notification-center `all`, warehouse-transfer
// `picking`, tabs page `settings`): the selection must stay clickable.
const demoItems = [
  { value: "all", label: "Tout", content: "Toutes" },
  { value: "mentions", label: "Mentions", content: "Mentions" },
  { value: "alerts", label: "Alertes", content: "Alertes" }
];

describe("Tabs", () => {
  it("keeps an activeValue initial tab clickable when uncontrolled (docs demos)", async () => {
    const onchange = vi.fn();
    const { container } = render(Tabs, {
      props: { items: demoItems, activeValue: "all", label: "Filtres", onchange }
    });
    expect(
      container.querySelector('[role="tab"][aria-selected="true"]')?.textContent
    ).toContain("Tout");

    const mentions = [...container.querySelectorAll('[role="tab"]')].find(
      (tab) => tab.textContent?.trim() === "Mentions"
    );
    await fireEvent.click(mentions!);
    expect(onchange).toHaveBeenCalledWith("mentions");
    expect(
      container.querySelector('[role="tab"][aria-selected="true"]')?.textContent
    ).toContain("Mentions");
    expect(container.querySelector('[role="tabpanel"]')?.textContent).toContain(
      "Mentions"
    );
  });

  it("stays parent-driven when controlled (ScopePanel)", async () => {
    const onchange = vi.fn();
    const { container } = render(Tabs, {
      props: {
        items: demoItems,
        activeValue: "all",
        controlled: true,
        label: "Filtres",
        onchange
      }
    });
    const mentions = [...container.querySelectorAll('[role="tab"]')].find(
      (tab) => tab.textContent?.trim() === "Mentions"
    );
    await fireEvent.click(mentions!);
    expect(onchange).toHaveBeenCalledWith("mentions");
    expect(
      container.querySelector('[role="tab"][aria-selected="true"]')?.textContent
    ).toContain("Tout");
  });
});
