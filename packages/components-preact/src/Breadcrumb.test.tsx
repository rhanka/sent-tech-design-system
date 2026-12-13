import { cleanup, render, screen } from "@testing-library/preact";
import { afterEach, describe, expect, it } from "vitest";
import { Breadcrumb } from "./Breadcrumb.js";

afterEach(cleanup);

const items = [
  { label: "Accueil", href: "/" },
  { label: "Factures", href: "/factures" },
  { label: "F-2026-001", current: true },
];

describe("Breadcrumb (Preact)", () => {
  it("renders the labelled trail and the class contract", () => {
    render(<Breadcrumb items={items} className="extra" />);
    const trail = screen.getByRole("navigation", { name: "Breadcrumb" });
    expect(trail.className).toBe("st-breadcrumb extra");
    expect(screen.getByRole("link", { name: "Accueil" }).getAttribute("href")).toBe("/");
    expect(screen.getByRole("link", { name: "Factures" }).getAttribute("href")).toBe("/factures");
  });

  it("hides every separator from assistive technology", () => {
    render(<Breadcrumb items={items} />);
    const separators = Array.from(document.querySelectorAll(".st-breadcrumb__separator"));
    expect(separators).toHaveLength(items.length - 1);
    for (const separator of separators) {
      expect(separator.tagName).toBe("SPAN");
      expect(separator.getAttribute("aria-hidden")).toBe("true");
      expect(separator.textContent).toBe("/");
    }
  });

  it("puts no separator after the last item", () => {
    render(<Breadcrumb items={items} />);
    const entries = Array.from(document.querySelectorAll(".st-breadcrumb li")) as HTMLLIElement[];
    expect(entries).toHaveLength(items.length);
    expect(entries[entries.length - 1]!.querySelector(".st-breadcrumb__separator")).toBeNull();
    // The last entry holds the current label and nothing else.
    expect(entries[entries.length - 1]!.textContent).toBe("F-2026-001");
  });

  it("keeps aria-current=\"page\" on the current item", () => {
    render(<Breadcrumb items={items} />);
    const current = screen.getByText("F-2026-001");
    expect(current.tagName).toBe("SPAN");
    expect(current.getAttribute("aria-current")).toBe("page");
    expect(document.querySelectorAll('[aria-current="page"]')).toHaveLength(1);
    // Linked, non-current entries carry no aria-current at all.
    expect(screen.getByRole("link", { name: "Accueil" }).hasAttribute("aria-current")).toBe(false);
    expect(screen.getByRole("link", { name: "Factures" }).hasAttribute("aria-current")).toBe(false);
  });
});
