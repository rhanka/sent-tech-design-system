import { cleanup, render, screen } from "@testing-library/preact";
import { afterEach, describe, expect, it } from "vitest";
import { SideNav } from "./SideNav.js";

afterEach(cleanup);

const items = [
  { label: "Vue d'ensemble", href: "/overview", active: true },
  { label: "Détails", href: "/details" },
  { label: "Réglages", href: "/settings" },
];

describe("SideNav (Preact)", () => {
  it("renders a labelled nav landmark carrying both class spellings", () => {
    render(<SideNav items={items} className="extra" />);
    const nav = screen.getByRole("navigation", { name: "Navigation" });
    expect(nav.tagName).toBe("NAV");
    expect(nav.className).toBe("st-sidenav st-sideNav extra");
    expect(nav.getAttribute("aria-label")).toBe("Navigation");
  });

  it("honours a consumer label and spreads the rest props on the nav", () => {
    render(<SideNav items={items} label="Sections" data-testid="sidenav" />);
    const nav = screen.getByTestId("sidenav");
    expect(nav.getAttribute("aria-label")).toBe("Sections");
    expect(nav.className).toBe("st-sidenav st-sideNav");
  });

  it("renders a real list: one <a> per item inside <ul><li>", () => {
    const { container } = render(<SideNav items={items} />);
    const nav = screen.getByRole("navigation", { name: "Navigation" });
    const list = nav.querySelector("ul") as HTMLUListElement;
    expect(list).not.toBeNull();
    expect(list.parentElement).toBe(nav);
    const entries = Array.from(list.querySelectorAll(":scope > li")) as HTMLLIElement[];
    expect(entries).toHaveLength(items.length);
    for (const [index, entry] of entries.entries()) {
      const link = entry.querySelector(":scope > a") as HTMLAnchorElement;
      expect(entry.tagName).toBe("LI");
      expect(link).not.toBeNull();
      expect(link.getAttribute("href")).toBe(items[index]!.href);
      expect(link.textContent).toBe(items[index]!.label);
    }
    // No link escapes the list structure.
    expect(nav.querySelectorAll("a")).toHaveLength(items.length);
    expect(container.querySelectorAll("nav > a")).toHaveLength(0);
  });

  it("marks the active item with aria-current=\"page\" and both active modifiers", () => {
    render(<SideNav items={items} />);
    const active = screen.getByRole("link", { name: "Vue d'ensemble" });
    expect(active.getAttribute("aria-current")).toBe("page");
    expect(active.className).toContain("st-sidenav__link--active");
    expect(active.className).toContain("st-sideNav__link--active");
    expect(active.className).toContain("st-sidenav__link");
    expect(active.className).toContain("st-sideNav__link");
  });

  it("leaves inactive items without any aria-current attribute", () => {
    render(<SideNav items={items} />);
    for (const name of ["Détails", "Réglages"]) {
      const link = screen.getByRole("link", { name });
      expect(link.hasAttribute("aria-current")).toBe(false);
      expect(link.getAttribute("aria-current")).toBeNull();
      expect(link.className).toBe("st-sidenav__link st-sideNav__link");
    }
  });
});
