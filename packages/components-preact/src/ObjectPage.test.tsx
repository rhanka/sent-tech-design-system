import { signal } from "@preact/signals";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/preact";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ObjectPage } from "./ObjectPage.js";
import type { ObjectPageProps } from "./ObjectPage.js";

afterEach(cleanup);

const breadcrumb = [
  { label: "Factures", href: "/factures" },
  { label: "F-2026-001" },
];

const kpis = [
  { label: "Montant", value: "12 400", unit: "EUR" },
  { label: "Échéance", value: "30 j" },
];

const fields = [
  { key: "Client", value: "Agropur" },
  { key: "Statut", value: "Validée" },
];

const relatedColumns = [
  { key: "ref", label: "Référence" },
  { key: "amount", label: "Montant", align: "end" as const },
];

const relatedRows = [{ id: "l1", ref: "L-1", amount: "6 200" }];

function renderObjectPage(overrides: Partial<ObjectPageProps> = {}) {
  return render(
    <ObjectPage
      breadcrumb={breadcrumb}
      entityTitle="F-2026-001"
      entityStatus={{ label: "Validée", tone: "success" }}
      primaryAction="Émettre"
      secondaryAction="Dupliquer"
      kpis={kpis}
      fieldsTitle="Champs"
      fields={fields}
      relatedTitle="Lignes"
      relatedColumns={relatedColumns}
      relatedRows={relatedRows}
      {...overrides}
    />,
  );
}

describe("ObjectPage (Preact)", () => {
  it("renders the Svelte screen skeleton: breadcrumb, title row, status badge, actions", () => {
    const { container } = renderObjectPage({ className: "extra" });
    const root = container.querySelector(".st-op") as HTMLElement;
    expect(root.className).toBe("st-op extra");

    const trail = screen.getByRole("navigation", { name: "Breadcrumb" });
    expect(trail.className).toBe("st-breadcrumb");
    expect(screen.getByRole("link", { name: "Factures" }).getAttribute("href")).toBe("/factures");
    expect(screen.getByRole("navigation", { name: "Breadcrumb" }).textContent).toContain("F-2026-001");

    const title = screen.getByRole("heading", { level: 1, name: "F-2026-001" });
    expect(title.className).toBe("st-op__title");
    expect(title.parentElement?.className).toBe("st-op__titleRow");
    const badge = title.parentElement?.querySelector(".st-badge") as HTMLElement;
    expect(badge.textContent).toBe("Validée");
    expect(badge.className).toContain("st-badge--success");
  });

  it("wires both header actions to their own callback", () => {
    const onprimaryaction = vi.fn();
    const onsecondaryaction = vi.fn();
    renderObjectPage({ onprimaryaction, onsecondaryaction });
    fireEvent.click(screen.getByRole("button", { name: "Dupliquer" }));
    expect(onsecondaryaction).toHaveBeenCalledTimes(1);
    expect(onprimaryaction).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Émettre" }));
    expect(onprimaryaction).toHaveBeenCalledTimes(1);
  });

  it("renders the KPI row with the unit in its own span", () => {
    const { container } = renderObjectPage();
    const row = container.querySelector(".st-op__kpi-row") as HTMLElement;
    expect(row.children).toHaveLength(2);
    const amount = row.children[0] as HTMLElement;
    expect(amount.className).toBe("st-op__kpi");
    expect(amount.querySelector(".st-op__kpiLabel")?.textContent).toBe("Montant");
    // The Svelte baseline compiles the unit span without a leading space, so the
    // rendered text is flush: same bytes in both packages.
    expect(amount.querySelector(".st-op__kpiValue")?.textContent).toBe("12 400EUR");
    expect(amount.querySelector(".st-op__kpiUnit")?.textContent).toBe("EUR");
    expect(row.children[1].querySelector(".st-op__kpiUnit")).toBeNull();
  });

  it("renders the fields as a description list with the section title", () => {
    const { container } = renderObjectPage();
    expect(screen.getByRole("heading", { level: 2, name: "Champs" }).className).toBe("st-op__sectionTitle");
    const list = container.querySelector("dl.st-op__dl") as HTMLElement;
    expect(list.children).toHaveLength(2);
    const first = list.children[0] as HTMLElement;
    expect(first.className).toBe("st-op__dlRow");
    expect(first.querySelector("dt.st-op__dt")?.textContent).toBe("Client");
    expect(first.querySelector("dd.st-op__dd")?.textContent).toBe("Agropur");
  });

  it("renders the related rows in a DataTable under their title", () => {
    renderObjectPage();
    expect(screen.getByRole("heading", { level: 2, name: "Lignes" }).className).toBe("st-op__sectionTitle");
    expect(screen.getByRole("columnheader", { name: /Référence/ })).toBeDefined();
    expect(screen.getByRole("cell", { name: "L-1" })).toBeDefined();
    expect(document.querySelector("td.st-dataTable__cell--end")?.textContent).toBe("6 200");
  });

  it("drops the optional regions when their props are empty", () => {
    renderObjectPage({
      breadcrumb: [],
      entityStatus: undefined,
      kpis: [],
      fields: [],
      relatedColumns: [],
      relatedRows: [],
      primaryAction: undefined,
      secondaryAction: undefined,
    });
    expect(screen.queryByRole("navigation", { name: "Breadcrumb" })).toBeNull();
    expect(document.querySelector(".st-op__kpi-row")).toBeNull();
    expect(document.querySelector(".st-op__fields")).toBeNull();
    expect(document.querySelector(".st-op__related")).toBeNull();
    expect(screen.queryAllByRole("button")).toHaveLength(0);
  });

  it("forwards unknown attributes to the root", () => {
    renderObjectPage({ "data-testid": "op", "aria-label": "Facture" } as Partial<ObjectPageProps>);
    const root = screen.getByTestId("op");
    expect(root.className).toBe("st-op");
    expect(root.getAttribute("aria-label")).toBe("Facture");
  });

  it("accepts signals for breadcrumb, kpis, fields, relatedRows and className, and follows post-mount mutations", async () => {
    const breadcrumbSignal = signal(breadcrumb);
    const kpisSignal = signal(kpis);
    const fieldsSignal = signal(fields);
    const relatedRowsSignal = signal(relatedRows);
    const classNameSignal = signal("x-op");
    renderObjectPage({
      breadcrumb: breadcrumbSignal,
      kpis: kpisSignal,
      fields: fieldsSignal,
      relatedRows: relatedRowsSignal,
      className: classNameSignal,
    });
    const root = document.querySelector(".st-op") as HTMLElement;
    expect(root.className).toBe("st-op x-op");
    expect(screen.getByRole("link", { name: "Factures" })).toBeDefined();

    breadcrumbSignal.value = [{ label: "Devis", href: "/devis" }, ...breadcrumb];
    await waitFor(() => expect(screen.getByRole("link", { name: "Devis" })).toBeDefined());

    kpisSignal.value = [...kpis, { label: "Reste dû", value: "0", unit: "EUR" }];
    await waitFor(() => expect(document.querySelectorAll(".st-op__kpi")).toHaveLength(3));

    fieldsSignal.value = [...fields, { key: "Devise", value: "EUR" }];
    await waitFor(() => expect(document.querySelectorAll(".st-op__dlRow")).toHaveLength(3));

    relatedRowsSignal.value = [...relatedRows, { id: "l2", ref: "L-2", amount: "6 200" }];
    await waitFor(() => expect(screen.getByRole("cell", { name: "L-2" })).toBeDefined());

    classNameSignal.value = "x-op-next";
    await waitFor(() => expect(root.className).toBe("st-op x-op-next"));
  });
});
