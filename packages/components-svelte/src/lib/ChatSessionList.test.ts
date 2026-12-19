import { fireEvent, render } from "@testing-library/svelte";
import { describe, expect, it } from "vitest";
import ChatSessionList from "./ChatSessionList.svelte";
import { formatRelativeTime } from "./chat-code.js";

const groups = [
  {
    id: "m1",
    label: "laptop",
    description: "online",
    tone: "success" as const,
    sessions: [
      { id: "s1", title: "Fix login", agent: "claude", status: "working", relativeTime: "2 min" },
      { id: "s2", title: "Refactor API", agent: "codex", status: "blocked", relativeTime: "10 min" }
    ]
  },
  {
    id: "m2",
    label: "ci-runner",
    sessions: [{ id: "s3", title: "Release notes", agent: "gemini", status: "waiting" }]
  }
];

const items = (container: HTMLElement) =>
  Array.from(container.querySelectorAll<HTMLElement>(".st-chatSessionList__item"));

describe("ChatSessionList", () => {
  it("renders groups with headings, titles, status, agent and relative time", () => {
    const { container, getByText } = render(ChatSessionList, {
      props: {
        groups,
        statusLabels: { working: "au travail", blocked: "bloquée", waiting: "en attente" },
        agentLabels: { claude: "Claude" }
      }
    });
    expect(container.querySelectorAll("h3")).toHaveLength(2);
    expect(getByText("laptop")).toBeTruthy();
    expect(getByText("online")).toBeTruthy();
    expect(getByText("au travail")).toBeTruthy();
    expect(getByText("bloquée")).toBeTruthy();
    expect(getByText("Claude")).toBeTruthy();
    expect(getByText("codex")).toBeTruthy();
    expect(getByText("2 min")).toBeTruthy();
    expect(items(container)).toHaveLength(3);
  });

  it("marks the active session and emits onselect on click", async () => {
    const selected: string[] = [];
    const { container } = render(ChatSessionList, {
      props: { groups, activeId: "s1", onselect: (id: string) => selected.push(id) }
    });
    expect(items(container)[0].getAttribute("aria-current")).toBe("true");
    await fireEvent.click(items(container)[2]);
    expect(selected).toEqual(["s3"]);
    expect(items(container)[2].getAttribute("aria-current")).toBe("true");
    expect(items(container)[0].hasAttribute("aria-current")).toBe(false);
  });

  it("does not select a disabled session", async () => {
    const selected: string[] = [];
    const { container } = render(ChatSessionList, {
      props: {
        sessions: [{ id: "a", title: "A", disabled: true }, { id: "b", title: "B" }],
        onselect: (id: string) => selected.push(id)
      }
    });
    await fireEvent.click(items(container)[0]);
    expect(selected).toEqual([]);
    expect(items(container)[0].getAttribute("aria-disabled")).toBe("true");
  });

  it("renders links for sessions with href", () => {
    const { container } = render(ChatSessionList, {
      props: { sessions: [{ id: "a", title: "A", href: "/s/a" }], activeId: "a" }
    });
    const link = container.querySelector("a.st-chatSessionList__item") as HTMLAnchorElement;
    expect(link.getAttribute("href")).toBe("/s/a");
    expect(link.getAttribute("aria-current")).toBe("page");
  });

  it("formats updatedAt with Intl.RelativeTimeFormat", () => {
    const now = Date.UTC(2026, 0, 1, 12, 0, 0);
    expect(formatRelativeTime(now - 5 * 60_000, "en", now)).toBe("5 minutes ago");
    expect(formatRelativeTime(now - 2 * 3600_000, "fr", now)).toBe("il y a 2 heures");
    expect(formatRelativeTime("not a date", "en", now)).toBeUndefined();
  });

  it("shows the empty label when there are no sessions", () => {
    const { getByText } = render(ChatSessionList, { props: { groups: [], emptyLabel: "Aucun poste" } });
    expect(getByText("Aucun poste")).toBeTruthy();
  });

  describe("a11y & keyboard", () => {
    it("is a labelled navigation with one tab stop (roving tabindex)", () => {
      const { container } = render(ChatSessionList, { props: { groups, activeId: "s2", label: "Sessions" } });
      expect(container.querySelector("nav")?.getAttribute("aria-label")).toBe("Sessions");
      expect(items(container).map((el) => el.getAttribute("tabindex"))).toEqual(["-1", "0", "-1"]);
      const labelledGroups = container.querySelectorAll("[role='group'][aria-labelledby]");
      expect(labelledGroups).toHaveLength(2);
      for (const section of labelledGroups) {
        expect(container.querySelector(`#${section.getAttribute("aria-labelledby")}`)?.tagName).toBe("H3");
      }
      for (const item of items(container)) expect(item.tagName).toBe("BUTTON");
    });

    it("renders a labelled group instead of a nav landmark when landmark=false", () => {
      const { container } = render(ChatSessionList, { props: { groups, landmark: false, label: "Sessions" } });
      expect(container.querySelector("nav")).toBeNull();
      const root = container.querySelector(".st-chatSessionList") as HTMLElement;
      expect(root.getAttribute("role")).toBe("group");
      expect(root.getAttribute("aria-label")).toBe("Sessions");
    });

    it("moves focus across groups with ArrowDown/ArrowUp/Home/End", async () => {
      const { container } = render(ChatSessionList, { props: { groups } });
      const [a, b, c] = items(container);
      a.focus();
      await fireEvent.keyDown(a, { key: "ArrowDown" });
      expect(document.activeElement).toBe(b);
      await fireEvent.keyDown(b, { key: "ArrowDown" });
      expect(document.activeElement).toBe(c);
      await fireEvent.keyDown(c, { key: "ArrowDown" });
      expect(document.activeElement).toBe(c);
      await fireEvent.keyDown(c, { key: "Home" });
      expect(document.activeElement).toBe(a);
      await fireEvent.keyDown(a, { key: "End" });
      expect(document.activeElement).toBe(c);
      await fireEvent.keyDown(c, { key: "ArrowUp" });
      expect(document.activeElement).toBe(b);
    });
  });
});

it("keeps controlled selection on the host and restores focus when a row disappears", async () => {
  const selected: string[] = [];
  const sessions = [
    { id: "a", title: "A" }, { id: "b", title: "B", href: "/b" },
    { id: "c", title: "C", disabled: true }, { id: "d", title: "D" }
  ];
  const { container, rerender } = render(ChatSessionList, {
    props: { sessions, controlled: true, activeId: "a", onselect: id => selected.push(id) }
  });
  const [a, b, c, d] = items(container);
  b.focus();
  expect(await fireEvent.click(b)).toBe(false);
  await fireEvent.click(c);
  expect(selected).toEqual(["b"]);
  expect(a.getAttribute("aria-current")).toBe("true");
  await rerender({ activeId: "b" });
  expect(b.getAttribute("aria-current")).toBe("page");
  await rerender({ sessions: sessions.filter(row => row.id !== "b") });
  expect(document.activeElement).toBe(d);
  await rerender({ activeId: "a", sessions: [sessions[0], { ...sessions[3], disabled: true }] });
  expect(document.activeElement).toBe(a);
});
