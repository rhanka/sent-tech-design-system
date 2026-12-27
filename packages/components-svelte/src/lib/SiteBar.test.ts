import { fireEvent, render } from "@testing-library/svelte";
import { createRawSnippet } from "svelte";
import { expect, it, vi } from "vitest";
import AppChrome from "./AppChrome.svelte";
import NavRail from "./NavRail.svelte";
import { X } from "./lucide/index.js";

const mark = createRawSnippet(() => ({ render: () => "<span>!</span>" }));

it("keeps the counted phone action out of the right drawer and dispatches it once", async () => {
  const onclick = vi.fn();
  const { container } = render(AppChrome, { props: {
    services: [
      { label: "Comments", count: 3, description: "Unread", mobileBar: true, icon: X, onclick },
      { label: "Share", opensDialog: true, icon: X, onclick }
    ],
    nav: [{ label: "Minutes", href: "/minutes", titleOnly: true }],
    mobileIdentity: mark, mobileMenuOpen: true, closeLabel: "Dismiss"
  } });
  const shortcut = container.querySelector(".st-appChrome__phoneActions button")!;
  expect(shortcut.getAttribute("aria-label")).toBe("Comments (3)");
  await fireEvent.click(shortcut);
  expect(onclick).toHaveBeenCalledTimes(1);
  const drawer = container.querySelector(".st-drawer")!;
  expect(drawer.textContent).toContain("Share");
  expect(drawer.textContent).not.toContain("Comments");
  expect(drawer.querySelector('a[href="/minutes"]')).toBeTruthy();
  expect(drawer.querySelector('[aria-label="Dismiss"]')).toBeTruthy();
});

it("keeps a rail item named, described and focusable with its text hidden", () => {
  const { component, container } = render(NavRail, { props: {
    iconOnly: true, items: [{ id: "tasks", label: "Tasks", icon: mark, indicator: mark, description: "Waiting" }]
  } });
  component.focusItem("tasks");
  const button = container.querySelector("button")!;
  expect(document.activeElement).toBe(button);
  expect(button.getAttribute("aria-label")).toBe("Tasks");
  expect(document.getElementById(button.getAttribute("aria-describedby")!)?.textContent).toBe("Waiting");
  expect(container.querySelector(".st-navRail__label")).toBeNull();
});

it("returns focus to More on Escape and before opening a service dialog", async () => {
  const onclick = vi.fn(() => document.activeElement);
  const { container } = render(AppChrome, { props: {
    services: [{ label: "More", icon: X, items: [{ label: "Share", icon: X, onclick, opensDialog: true }] }]
  } });
  const more = container.querySelector<HTMLButtonElement>('[aria-label="More"]')!;
  for (const activate of [false, true]) {
    await fireEvent.click(more);
    const item = container.querySelector<HTMLButtonElement>(".st-appChrome__service .st-appChrome__menuItem")!;
    item.focus();
    if (activate) await fireEvent.click(item);
    else await fireEvent.keyDown(item, { key: "Escape" });
    expect(document.activeElement).toBe(more);
    expect(more.getAttribute("aria-expanded")).toBe("false");
  }
  expect(onclick).toHaveBeenCalledTimes(1);
  expect(onclick.mock.results[0]?.value).toBe(more);
});
