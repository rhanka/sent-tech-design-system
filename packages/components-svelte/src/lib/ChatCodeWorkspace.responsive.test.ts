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

  it("shows the pending count beside the session title", () => {
    atWidth(390);
    const { container } = render(ChatCodeWorkspace, {
      props: { groups, activeId: "s1", pendingCount: 2, labels: { pending: "{count} en attente" } }
    });
    expect(container.querySelector(".st-chatCodeWorkspace__heading")?.textContent).toContain("2 en attente");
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

});
