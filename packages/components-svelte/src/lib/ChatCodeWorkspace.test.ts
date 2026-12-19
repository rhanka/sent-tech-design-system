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

const thread = createRawSnippet(() => ({ render: () => "<p class='demo-msg'>hello</p>" }));

describe("ChatCodeWorkspace", () => {
  it("composes AppShell workspace with the session list, the thread and the composer", () => {
    const { container } = render(ChatCodeWorkspace, {
      props: { groups, activeId: "s1", children: thread, compact: false }
    });
    expect(container.querySelector("[data-st-app-shell-variant='workspace']")).toBeTruthy();
    expect(container.querySelector(".st-appShell__navigationPanel .st-chatSessionList")).toBeTruthy();
    expect(container.querySelector(".st-appShell__main .st-chatThread .demo-msg")).toBeTruthy();
    expect(container.querySelector(".st-appShell__main .st-chatComposer")).toBeTruthy();
    expect(container.querySelector(".st-chatCodeWorkspace__title")?.textContent).toBe("Fix login");
  });

  it("shows the session action for the selected session and emits it", async () => {
    const taken: string[] = [];
    const { getByText, getAllByText } = render(ChatCodeWorkspace, {
      props: {
        groups,
        activeId: "s2",
        compact: false,
        sessionActionLabel: "Prendre la main",
        statusLabels: { blocked: "bloquée" },
        onsessionaction: (session: { id: string }) => taken.push(session.id)
      }
    });
    expect(getAllByText("bloquée")).toHaveLength(2);
    await fireEvent.click(getByText("Prendre la main"));
    expect(taken).toEqual(["s2"]);
  });

  it("hides the session action when no session is selected", () => {
    const { queryByText } = render(ChatCodeWorkspace, {
      props: { groups, compact: false, sessionActionLabel: "Prendre la main" }
    });
    expect(queryByText("Prendre la main")).toBeNull();
  });

  it("renders the empty state when there is no session", () => {
    const { container, getByText } = render(ChatCodeWorkspace, {
      props: { groups: [], compact: false, emptyTitle: "Aucun poste connecté", emptyMessage: "Lancez l'agent." }
    });
    expect(container.querySelector(".st-empty-state")).toBeTruthy();
    expect(getByText("Aucun poste connecté")).toBeTruthy();
    expect(container.querySelector(".st-chatComposer")).toBeNull();
  });

  it("selecting a session updates the header", async () => {
    const { container } = render(ChatCodeWorkspace, { props: { groups, activeId: "s1", compact: false } });
    const second = container.querySelector("[data-session-id='s2']") as HTMLElement;
    await fireEvent.click(second);
    expect(container.querySelector(".st-chatCodeWorkspace__title")?.textContent).toBe("Refactor API");
  });

  describe("compact (phone) layout & a11y", () => {
    it("collapses the side pane behind a labelled toggle", async () => {
      const { container } = render(ChatCodeWorkspace, {
        props: { groups, activeId: "s1", compact: true, openSessionsLabel: "Afficher les sessions" }
      });
      const root = container.querySelector(".st-chatCodeWorkspace") as HTMLElement;
      expect(root.dataset.compact).toBe("true");
      expect(root.dataset.paneOpen).toBe("false");
      const toggle = container.querySelector(".st-chatCodeWorkspace__toggle button") as HTMLButtonElement;
      expect(toggle.getAttribute("aria-label")).toBe("Afficher les sessions");
      expect(toggle.getAttribute("aria-expanded")).toBe("false");
      const pane = container.querySelector(`#${toggle.getAttribute("aria-controls")}`) as HTMLElement;
      expect(pane.hidden).toBe(true);
      await fireEvent.click(toggle);
      expect(toggle.getAttribute("aria-expanded")).toBe("true");
      expect(pane.hidden).toBe(false);
      expect(root.dataset.paneOpen).toBe("true");
    });

    it("closes the pane on selection and on Escape, returning focus to the toggle", async () => {
      const { container } = render(ChatCodeWorkspace, {
        props: { groups, activeId: "s1", compact: true, sidePaneOpen: true }
      });
      const toggle = container.querySelector(".st-chatCodeWorkspace__toggle button") as HTMLButtonElement;
      const row = container.querySelector("[data-session-id='s2']") as HTMLElement;
      await fireEvent.click(row);
      await new Promise((resolve) => setTimeout(resolve, 0));
      expect(toggle.getAttribute("aria-expanded")).toBe("false");
      expect(document.activeElement).toBe(toggle);

      await fireEvent.click(toggle);
      const first = container.querySelector("[data-session-id='s1']") as HTMLElement;
      first.focus();
      await fireEvent.keyDown(first, { key: "Escape" });
      expect(toggle.getAttribute("aria-expanded")).toBe("false");
      expect(document.activeElement).toBe(toggle);
    });

    it("closes the pane from the scrim", async () => {
      const { container } = render(ChatCodeWorkspace, {
        props: { groups, activeId: "s1", compact: true, sidePaneOpen: true }
      });
      const scrim = container.querySelector(".st-chatCodeWorkspace__scrim") as HTMLElement;
      expect(scrim.getAttribute("aria-hidden")).toBe("true");
      await fireEvent.click(scrim);
      expect(container.querySelector(".st-chatCodeWorkspace__scrim")).toBeNull();
      expect((container.querySelector(".st-chatCodeWorkspace__pane") as HTMLElement).hidden).toBe(true);
    });

    it("has no toggle on the wide layout and keeps the pane visible", () => {
      const { container } = render(ChatCodeWorkspace, { props: { groups, compact: false } });
      expect(container.querySelector(".st-chatCodeWorkspace__toggle")).toBeNull();
      expect((container.querySelector(".st-chatCodeWorkspace__pane") as HTMLElement).hidden).toBe(false);
    });

    it("labels its landmarks", () => {
      const { container } = render(ChatCodeWorkspace, {
        props: { groups, activeId: "s1", compact: false, sessionsLabel: "Sessions", threadLabel: "Conversation" }
      });
      expect(container.querySelector("aside")?.getAttribute("aria-label")).toBe("Sessions");
      // The AppShell aside is the landmark; the list inside is a plain labelled group.
      expect(container.querySelector("nav")).toBeNull();
      expect(container.querySelector(".st-chatSessionList")?.getAttribute("role")).toBe("group");
      expect(container.querySelector("[role='log']")?.getAttribute("aria-label")).toBe("Conversation");
      expect(container.querySelector("textarea")?.getAttribute("aria-label")).toBeTruthy();
    });
  });
});

it("returns focus after a compact selection without changing controlled authority", async () => {
  const { container, rerender } = render(ChatCodeWorkspace, {
    props: { groups, activeId: "s1", controlled: true, compact: true, sidePaneOpen: true }
  });
  await fireEvent.click(container.querySelector<HTMLElement>("[data-session-id='s2']")!);
  expect(document.activeElement).toBe(container.querySelector(".st-chatCodeWorkspace__toggle button"));
  expect(container.querySelector(".st-chatCodeWorkspace__title")?.textContent).toBe("Fix login");
  await rerender({ activeId: "s2" });
  expect(container.querySelector(".st-chatCodeWorkspace__title")?.textContent).toBe("Refactor API");
});

it("mounts the supplied application header inside the shell above session controls", () => {
  const appHeader = createRawSnippet(() => ({ render: () => "<header>Remote</header>" }));
  const { container } = render(ChatCodeWorkspace, { props: { groups, appHeader } });
  const chrome = container.querySelector(".st-appShell__topChrome")!;
  expect(chrome.firstElementChild?.textContent).toBe("Remote");
  expect(chrome.querySelector(".st-chatCodeWorkspace__bar")).toBeTruthy();
});
