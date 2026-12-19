import { createRawSnippet } from "svelte";
import { fireEvent, render } from "@testing-library/svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import ChatCodeWorkspace from "./ChatCodeWorkspace.svelte";

const groups = [{ id: "m1", label: "laptop", sessions: [{ id: "s1", title: "Fix login", status: "working" }] }];
const terminal = createRawSnippet(() => ({ render: () => "<div id='terminal-panel'>xterm</div>" }));

function atWidth(width: number) {
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue({ width } as DOMRect);
  vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
}

const root = (container: HTMLElement) => container.querySelector(".st-chatCodeWorkspace") as HTMLElement;

describe("ChatCodeWorkspace responsive grid (S6)", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("shows three columns at 1440 px and folds the terminal behind its toggle at 1024 px", async () => {
    atWidth(1440);
    const wide = render(ChatCodeWorkspace, { props: { groups, activeId: "s1", terminal } });
    expect(root(wide.container).dataset.tier).toBe("wide");
    expect(root(wide.container).dataset.terminalOpen).toBe("true");
    wide.unmount();

    atWidth(1024);
    const { container } = render(ChatCodeWorkspace, { props: { groups, activeId: "s1", terminal } });
    expect(root(container).dataset.tier).toBe("medium");
    expect(root(container).dataset.terminalOpen).toBe("false");
    expect((container.querySelector(".st-chatCodeWorkspace__pane") as HTMLElement).hidden).toBe(false);
    const toggle = container.querySelector(".st-chatCodeWorkspace__terminalToggle") as HTMLButtonElement;
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    await fireEvent.click(toggle);
    expect(root(container).dataset.terminalOpen).toBe("true");
  });

  it("at 390 px swaps the conversation and terminal tabs with the keyboard, keeping both mounted", async () => {
    atWidth(390);
    const changes: unknown[] = [];
    const { container, getByRole } = render(ChatCodeWorkspace, {
      props: { groups, activeId: "s1", terminal, pendingCount: 2, onpanechange: (d: unknown) => changes.push(d) }
    });
    expect(root(container).dataset.tier).toBe("compact");
    expect(container.querySelector(".st-chatCodeWorkspace__terminalToggle")).toBeNull();
    expect(container.querySelector(".st-chatCodeWorkspace__heading")?.textContent).toContain("2 pending");
    const tabs = getByRole("tablist").querySelectorAll<HTMLButtonElement>("[role='tab']");
    expect([...tabs].map((tab) => tab.getAttribute("aria-selected"))).toEqual(["true", "false"]);
    expect([...tabs].map((tab) => tab.tabIndex)).toEqual([0, -1]);
    const panel = container.querySelector(`#${tabs[0].getAttribute("aria-controls")}`) as HTMLElement;
    expect(panel.getAttribute("role")).toBe("tabpanel");
    const textarea = container.querySelector("textarea") as HTMLTextAreaElement;
    await fireEvent.input(textarea, { target: { value: "draft" } });
    const node = container.querySelector("#terminal-panel");

    tabs[0].focus();
    await fireEvent.keyDown(tabs[0], { key: "ArrowRight" });
    expect(root(container).dataset.activePane).toBe("terminal");
    expect(root(container).dataset.terminalOpen).toBe("true");
    expect(document.activeElement).toBe(tabs[1]);
    expect(container.querySelector(`#${tabs[1].getAttribute("aria-controls")} #terminal-panel`)).toBe(node);

    await fireEvent.keyDown(tabs[1], { key: "Home" });
    expect(root(container).dataset.activePane).toBe("conversation");
    expect(container.querySelector("textarea")).toBe(textarea);
    expect(textarea.value).toBe("draft");
    expect(container.querySelector("#terminal-panel")).toBe(node);
    expect(changes).toEqual([
      { pane: "terminal", open: true },
      { pane: "conversation", open: true }
    ]);
  });

  it("closes the drawer on Escape without touching a pending permission", async () => {
    atWidth(390);
    const choices: string[] = [];
    const changes: unknown[] = [];
    const thread = createRawSnippet(() => ({ render: () => "<button class='decide'>Allow once</button>" }));
    const { container } = render(ChatCodeWorkspace, {
      props: { groups, activeId: "s1", terminal, children: thread, sidePaneOpen: true, onpanechange: (d: unknown) => changes.push(d) }
    });
    container.querySelector(".decide")?.addEventListener("click", () => choices.push("allow"));
    const row = container.querySelector("[data-session-id='s1']") as HTMLElement;
    row.focus();
    await fireEvent.keyDown(row, { key: "Escape" });
    expect(root(container).dataset.paneOpen).toBe("false");
    expect(changes).toEqual([{ pane: "sessions", open: false }]);
    await fireEvent.keyDown(container.querySelector(".decide") as HTMLElement, { key: "Escape" });
    expect(choices).toEqual([]);
    expect(document.activeElement).toBe(container.querySelector(".st-chatCodeWorkspace__toggle button"));
  });

  it("closes the drawer on Escape pressed right after the toggle opened it", async () => {
    atWidth(390);
    const { container } = render(ChatCodeWorkspace, { props: { groups, activeId: "s1", terminal } });
    const toggle = container.querySelector(".st-chatCodeWorkspace__toggle button") as HTMLButtonElement;
    toggle.focus();
    await fireEvent.click(toggle);
    expect(root(container).dataset.paneOpen).toBe("true");
    await fireEvent.keyDown(toggle, { key: "Escape" });
    expect(root(container).dataset.paneOpen).toBe("false");
    expect(document.activeElement).toBe(toggle);
  });

  it("is compact at exactly 768 px, like the AppShell max-width 48rem stacking", () => {
    atWidth(768);
    const { container } = render(ChatCodeWorkspace, { props: { groups, activeId: "s1", terminal } });
    expect(root(container).dataset.tier).toBe("compact");
  });

  it("keeps the scrim over the compact Terminal tab and closes the drawer on click", async () => {
    atWidth(390);
    const { container } = render(ChatCodeWorkspace, {
      props: { groups, activeId: "s1", terminal, activePane: "terminal", sidePaneOpen: true }
    });
    expect(root(container).dataset.activePane).toBe("terminal");
    await fireEvent.click(container.querySelector(".st-chatCodeWorkspace__scrim") as HTMLElement);
    expect(root(container).dataset.paneOpen).toBe("false");
  });
});
