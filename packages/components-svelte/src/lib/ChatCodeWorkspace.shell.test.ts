import { fireEvent, render } from "@testing-library/svelte";
import { describe, expect, it } from "vitest";
import ChatCodeWorkspace from "./ChatCodeWorkspace.svelte";

const groups = [
  {
    id: "m1",
    label: "laptop",
    sessions: [
      { id: "s1", title: "Fix login", agent: "claude", status: "working" },
      { id: "s2", title: "Refactor API", agent: "codex", status: "blocked" }
    ]
  }
];

describe("ChatCodeWorkspace shell (S5)", () => {
  for (const layout of ["standalone", "embedded"] as const) {
    it(`renders one navigation and one named main in ${layout} layout`, () => {
      const { container } = render(ChatCodeWorkspace, {
        props: { groups, activeId: "s1", compact: false, layout, mainId: "main-panel" }
      });
      const root = container.querySelector(".st-chatCodeWorkspace") as HTMLElement;
      expect(root.dataset.layout).toBe(layout);
      expect(container.querySelectorAll("main")).toHaveLength(1);
      expect(container.querySelector("main")?.id).toBe("main-panel");
      const asides = [...container.querySelectorAll("aside")].map((node) => node.getAttribute("aria-label"));
      expect(asides).toEqual(["Sessions"]);
      expect(container.querySelector("header, [role='banner']")).toBeNull();
    });
  }

  it("emits one typed session intent and honours disabled and busy", async () => {
    const intents: unknown[] = [];
    const props = {
      groups,
      activeId: "s2",
      compact: false,
      sessionActionLabel: "Rendre la main",
      sessionActionKind: "release" as const,
      onsessionaction: (_: unknown, intent: unknown) => intents.push(intent)
    };
    const { getByText, rerender } = render(ChatCodeWorkspace, { props });
    const button = getByText("Rendre la main").closest("button") as HTMLButtonElement;
    await fireEvent.click(button);
    expect(intents).toEqual([{ id: "s2", action: "release" }]);
    await rerender({ sessionActionBusy: true });
    expect(button.disabled).toBe(true);
    expect(button.getAttribute("aria-busy")).toBe("true");
    await rerender({ sessionActionBusy: false, sessionActionDisabled: true });
    await fireEvent.click(button);
    expect(button.disabled).toBe(true);
    expect(intents).toHaveLength(1);
  });

});
