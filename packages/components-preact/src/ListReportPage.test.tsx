import { signal } from "@preact/signals";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/preact";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ListReportPage } from "./ListReportPage.js";
import type { ListReportPageProps } from "./ListReportPage.js";

afterEach(cleanup);

const navItems = [
  { label: "Vue d'ensemble", href: "/overview", active: true },
  { label: "Détails", href: "/details" },
];

const columns = [
  { key: "name", label: "Nom" },
  { key: "status", label: "Statut", sortable: false },
];

const rows = [
  { id: "1", name: "Alpha", status: "Actif" },
  { id: "2", name: "Beta", status: "Inactif" },
];

function renderListReportPage(overrides: Partial<ListReportPageProps> = {}) {
  return render(
    <ListReportPage
      appTitle="Sentropic"
      navItems={navItems}
      pageTitle="Factures"
      primaryAction="Créer"
      secondaryAction="Exporter"
      searchLabel="Rechercher une facture"
      searchPlaceholder="Rechercher…"
      filters={[{ field: "Pays", value: "France" }, { field: "Statut", value: "Actif", operator: "=" }]}
      columns={columns}
      rows={rows}
      {...overrides}
    />,
  );
}

describe("ListReportPage (Preact)", () => {
  it("renders the Svelte screen skeleton: header, aside, main title bar", () => {
    const { container } = renderListReportPage({ className: "extra" });
    const root = container.querySelector(".st-lrp") as HTMLElement;
    expect(root.className).toBe("st-lrp extra");
    expect(root.querySelector(".st-lrp__header .st-lrp__appTitle")?.textContent).toBe("Sentropic");

    const aside = root.querySelector(".st-lrp__aside");
    expect(aside?.className).toBe("st-lrp__aside");
    expect(aside?.querySelector("nav.st-sidenav")?.getAttribute("aria-label")).toBe("Navigation");

    const titleBar = root.querySelector(".st-lrp__titlebar");
    const title = screen.getByRole("heading", { level: 1, name: "Factures" });
    expect(title.className).toBe("st-lrp__pageTitle");
    expect(title.parentElement).toBe(titleBar);
    expect(screen.getByRole("main").className).toBe("st-lrp__main");
  });

  it("renders the nav items with the SideNav active modifier", () => {
    renderListReportPage();
    const link = screen.getByRole("link", { name: "Vue d'ensemble" });
    expect(link.getAttribute("href")).toBe("/overview");
    expect(link.className).toContain("st-sidenav__link--active");
    expect(screen.getByRole("link", { name: "Détails" }).className).not.toContain("--active");
  });

  it("splits the title actions into secondary and primary buttons, firing only the primary callback", () => {
    const onprimaryaction = vi.fn();
    renderListReportPage({ onprimaryaction });
    const secondary = screen.getByRole("button", { name: "Exporter" });
    const primary = screen.getByRole("button", { name: "Créer" });
    expect(secondary.className).toContain("st-button--secondary");
    expect(primary.className).toContain("st-button--primary");
    fireEvent.click(secondary);
    expect(onprimaryaction).not.toHaveBeenCalled();
    fireEvent.click(primary);
    expect(onprimaryaction).toHaveBeenCalledTimes(1);
  });

  it("owns the search field: label wiring, placeholder, per-keystroke onsearch", () => {
    const onsearch = vi.fn();
    renderListReportPage({ onsearch });
    const input = screen.getByRole("searchbox") as HTMLInputElement;
    const label = screen.getByText("Rechercher une facture").closest("label") as HTMLLabelElement;
    expect(input.id).not.toBe("");
    expect(label.className).toBe("st-field__control");
    expect(label.getAttribute("for")).toBe(input.id);
    expect(input.className).toBe("st-search__control st-search__input");
    expect(input.placeholder).toBe("Rechercher…");
    fireEvent.input(input, { target: { value: "Alpha" } });
    expect(onsearch).toHaveBeenCalledWith("Alpha");
    expect(input.value).toBe("Alpha");
  });

  it("routes the Search clear button through the query state and onsearch(\"\")", () => {
    const onsearch = vi.fn();
    renderListReportPage({ onsearch });
    const input = screen.getByRole("searchbox") as HTMLInputElement;
    fireEvent.input(input, { target: { value: "abc" } });
    expect(input.value).toBe("abc");
    fireEvent.click(screen.getByRole("button", { name: "Clear search" }));
    expect(input.value).toBe("");
    expect(onsearch.mock.calls).toEqual([["abc"], [""]]);
  });

  it("renders the filters as a labelled group of pills", () => {
    renderListReportPage();
    const group = screen.getByRole("group", { name: "Filtres actifs" });
    expect(group.className).toBe("st-filterBar");
    expect(group.textContent).toContain("Pays");
    expect(group.textContent).toContain("France");
    expect(group.textContent).toContain("Statut");
    expect(group.textContent).toContain("=");
  });

  it("renders the DataTable columns and the row values", () => {
    renderListReportPage();
    expect(screen.getByRole("columnheader", { name: /Nom/ })).toBeDefined();
    // `sortable: false` on the column: a plain header, no sort button.
    expect(screen.getByRole("columnheader", { name: "Statut" }).textContent).toBe("Statut");
    expect(screen.getByRole("cell", { name: "Alpha" })).toBeDefined();
    expect(screen.getByRole("cell", { name: "Inactif" })).toBeDefined();
  });

  it("keeps every row visible when no pageSize is given, and paginates when one is", () => {
    const { unmount } = renderListReportPage();
    expect(screen.getAllByRole("row")).toHaveLength(3);
    expect(screen.queryByRole("navigation", { name: "Pagination" })).toBeNull();
    unmount();
    renderListReportPage({ pageSize: 1 });
    expect(screen.getAllByRole("row")).toHaveLength(2);
    expect(screen.getByRole("navigation", { name: "Pagination" })).toBeDefined();
  });

  it("drops the optional regions when their props are absent", () => {
    renderListReportPage({ navItems: [], filters: [], secondaryAction: undefined });
    expect(document.querySelector(".st-lrp__aside")).toBeNull();
    expect(screen.queryByRole("group", { name: "Filtres actifs" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Exporter" })).toBeNull();
    expect(screen.getByRole("button", { name: "Créer" })).toBeDefined();
  });

  it("forwards unknown attributes to the root, and never spreads the inert row actions", () => {
    const { container } = renderListReportPage({
      "data-testid": "lrp",
      "aria-label": "Factures",
      rowActions: [{ value: "open", label: "Ouvrir" }, { value: "delete", label: "Supprimer", danger: true }],
      rowActionsLabel: "Actions",
    } as Partial<ListReportPageProps>);
    const root = screen.getByTestId("lrp");
    expect(root.getAttribute("aria-label")).toBe("Factures");
    expect(container.innerHTML).not.toContain("rowaction");
    expect(screen.queryByRole("button", { name: "Ouvrir" })).toBeNull();
  });

  it("accepts signals for rows, filters, navItems and className, and follows post-mount mutations", async () => {
    const rowsSignal = signal(rows);
    const filtersSignal = signal([{ field: "Pays", value: "France" }]);
    const navSignal = signal([{ label: "Vue d'ensemble", href: "/overview" }]);
    const classNameSignal = signal("x-lrp");
    renderListReportPage({
      rows: rowsSignal,
      filters: filtersSignal,
      navItems: navSignal,
      className: classNameSignal,
    });
    const root = document.querySelector(".st-lrp") as HTMLElement;
    expect(root.className).toBe("st-lrp x-lrp");
    expect(screen.getAllByRole("row")).toHaveLength(3);

    rowsSignal.value = [...rows, { id: "3", name: "Gamma", status: "Actif" }];
    await waitFor(() => expect(screen.getByRole("cell", { name: "Gamma" })).toBeDefined());

    filtersSignal.value = [{ field: "Pays", value: "France" }, { field: "Statut", value: "Actif" }];
    await waitFor(() => expect(screen.getByRole("group", { name: "Filtres actifs" }).textContent).toContain("Statut"));

    navSignal.value = [...navItems];
    await waitFor(() => expect(screen.getByRole("link", { name: "Détails" })).toBeDefined());

    classNameSignal.value = "x-lrp-next";
    await waitFor(() => expect(root.className).toBe("st-lrp x-lrp-next"));
  });
});
