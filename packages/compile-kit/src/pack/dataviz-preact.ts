// Private pack dataviz facade: @sentropic/dataviz-preact (L1b preview).
// Stable pack-local module for the admitted KpiCard and DataTable exports.
// Shapes mirror the DS dataviz components (value/select handlers, row
// selection); state flows through @preact/signals reads in render. Shares
// the single preact instance via the logical specifier. No React here.

import { h } from "preact";

export interface KpiCardProps {
  value: number | string;
  label?: string;
  onSelect?: () => void;
}

export interface DataRow {
  id: number | string;
  label: string;
}

export interface DataTableProps {
  rows: readonly DataRow[];
  selected?: number | string | undefined;
  onRow?: (id: number | string) => void;
}

// Class names follow packages/components-react/src/styles.css (st-kpiCard,
// st-dataTable), vendored into the closure as ds-styles.css.
export function KpiCard(props: KpiCardProps): unknown {
  return h(
    "div",
    { class: "st-kpiCard", onClick: props.onSelect, role: props.onSelect ? "button" : undefined },
    h("span", { class: "st-kpiCard__label" }, props.label ?? "KPI"),
    h("span", { class: "st-kpiCard__number" }, String(props.value)),
  );
}

export function DataTable(props: DataTableProps): unknown {
  return h(
    "table",
    { class: "st-dataTable" },
    h(
      "tbody",
      null,
      props.rows.map((row) =>
        h(
          "tr",
          { onClick: () => props.onRow?.(row.id) },
          h("td", null, String(row.label)),
        ),
      ),
    ),
  );
}
