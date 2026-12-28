import { fireEvent, render, screen } from "@testing-library/svelte";
import { createRawSnippet } from "svelte";
import { describe, expect, it, vi } from "vitest";
import NavRail from "./NavRail.svelte";

const icon = createRawSnippet(() => ({ render: () => '<svg aria-hidden="true"></svg>' }));
const items = [
  { id: "new", label: "New", icon },
  { id: "home", label: "Home", href: "#home", icon, active: true },
  { id: "pending", label: "Pending", description: "Waiting", indicator: icon, icon },
  { id: "locked", label: "Locked", href: "#locked", disabled: true, icon }
];

describe("NavRail", () => {
  it("uses small ghost controls for icon actions and links, keeping names, state and focus order", async () => {
    const onItemSelect = vi.fn();
    const { container, component } = render(NavRail, { props: { items, iconOnly: true, onItemSelect } });
    const controls = container.querySelectorAll(".st-navRail__item.st-iconButton--sm.st-iconButton--ghost");
    expect(Array.from(controls, el => el.getAttribute("aria-label"))).toEqual(items.map(item => item.label));
    expect(container.querySelector(".st-navRail__label")).toBeNull();
    const link = screen.getByRole("link", { name: "Home" });
    expect(link.getAttribute("href")).toBe("#home");
    expect(link.getAttribute("aria-current")).toBe("page");
    component.focusItem("home");
    expect(document.activeElement).toBe(link);
    const pending = screen.getByRole("button", { name: "Pending", description: "Waiting" });
    expect(pending.querySelector(".st-navRail__indicator")?.getAttribute("aria-hidden")).toBe("true");
    const locked = screen.getByRole("button", { name: "Locked" });
    expect(locked.hasAttribute("disabled")).toBe(true);
    await fireEvent.click(locked);
    expect(onItemSelect).not.toHaveBeenCalled();
    await fireEvent.click(pending, { detail: 1 });
    expect(onItemSelect).toHaveBeenCalledWith("pending", expect.objectContaining({ detail: 1 }));
  });

  it("keeps the labelled rail's text, link, active treatment and callback", async () => {
    const onItemSelect = vi.fn();
    const { container } = render(NavRail, { props: { items, onItemSelect } });
    expect(container.querySelector(".st-iconButton")).toBeNull();
    expect(Array.from(container.querySelectorAll(".st-navRail__label"), el => el.textContent))
      .toEqual(items.map(item => item.label));
    expect(screen.getByRole("link", { name: "Home" }).classList.contains("st-navRail__item--active")).toBe(true);
    await fireEvent.click(screen.getByRole("button", { name: "New" }));
    expect(onItemSelect).toHaveBeenCalledWith("new");
  });
});
