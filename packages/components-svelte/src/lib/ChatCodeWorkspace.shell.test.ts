import { createRawSnippet } from "svelte";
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

const terminal = createRawSnippet(() => ({ render: () => "<div id='terminal-panel'>xterm</div>" }));

describe("ChatCodeWorkspace shell (S5)", () => {
  for (const layout of ["standalone", "embedded"] as const) {
    it(`renders one navigation, one named main and one terminal context in ${layout} layout`, () => {
      const { container } = render(ChatCodeWorkspace, {
        props: { groups, activeId: "s1", compact: false, layout, mainId: "main-panel", terminal }
      });
      const root = container.querySelector(".st-chatCodeWorkspace") as HTMLElement;
      expect(root.dataset.layout).toBe(layout);
      expect(container.querySelectorAll("main")).toHaveLength(1);
      expect(container.querySelector("main")?.id).toBe("main-panel");
      const asides = [...container.querySelectorAll("aside")].map((node) => node.getAttribute("aria-label"));
      expect(asides).toEqual(["Sessions", "Terminal"]);
      expect(container.querySelectorAll("#terminal-panel")).toHaveLength(1);
      expect(container.querySelector("header, [role='banner']")).toBeNull();
    });
  }

  it("omits the context panel and its toggle without a terminal", () => {
    const { container } = render(ChatCodeWorkspace, { props: { groups, activeId: "s1", compact: false } });
    expect(container.querySelector(".st-appShell__contextPanel")).toBeNull();
    expect(container.querySelector(".st-chatCodeWorkspace__terminalToggle")).toBeNull();
  });

  it("collapses the terminal without unmounting it and reports the layout-only intent", async () => {
    const changes: unknown[] = [];
    const { container, rerender } = render(ChatCodeWorkspace, {
      props: { groups, activeId: "s1", compact: false, terminal, onpanechange: (d: unknown) => changes.push(d) }
    });
    const node = container.querySelector("#terminal-panel");
    const toggle = container.querySelector(".st-chatCodeWorkspace__terminalToggle") as HTMLButtonElement;
    expect(toggle.getAttribute("aria-expanded")).toBe("true");
    expect(container.querySelector(`#${toggle.getAttribute("aria-controls")} #terminal-panel`)).toBe(node);
    await fireEvent.click(toggle);
    const root = container.querySelector(".st-chatCodeWorkspace") as HTMLElement;
    expect(root.dataset.terminalOpen).toBe("false");
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    expect(changes).toEqual([{ pane: "terminal", open: false }]);
    await rerender({ terminalOpen: true, compact: true });
    await rerender({ compact: false, activeId: "s2" });
    expect(container.querySelector("#terminal-panel")).toBe(node);
    expect(container.querySelectorAll("#terminal-panel")).toHaveLength(1);
  });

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

  it("lets the host drive the terminal panel state", async () => {
    const { container, rerender } = render(ChatCodeWorkspace, {
      props: { groups, compact: false, terminal, terminalOpen: false, labels: { showTerminal: "Afficher le terminal" } }
    });
    const toggle = container.querySelector(".st-chatCodeWorkspace__terminalToggle") as HTMLButtonElement;
    expect(toggle.textContent?.trim()).toBe("Afficher le terminal");
    await rerender({ terminalOpen: true });
    expect((container.querySelector(".st-chatCodeWorkspace") as HTMLElement).dataset.terminalOpen).toBe("true");
  });
});
