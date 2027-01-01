import { anchorId, list, text } from "./types.js";
import type { AdapterContext, FocusAdapter } from "./types.js";

/**
 * DataTable — the sortable, filterable option comparison.
 *
 * WHY THE CONTRACT USES PLAIN ARRAYS
 * The DS `DataTableColumn` carries `cell`, `cellDecoration` and a
 * `Record<rowId, Record<colId, decoration>>` map: three code-or-open-map
 * surfaces. The Focus contract replaces them with `columns: string[]` and
 * `rows: string[][]`, keeps the DS component for the rendering (headers, sort
 * affordances, aria-sort, pagination) and expresses sorting and filtering as
 * action descriptors wired to local Signals.
 *
 * SORTING ORDER
 * The adapter sorts with unsigned UTF-16 ordinal comparison, then hands the
 * sorted rows and the `sortBy` state to the DS table so its headers and
 * aria-sort agree. The DS comparator uses `localeCompare`; for the mixed-case
 * ASCII data of a dossier the two agree, and the ordinal order is what the
 * document actually pins. Making the DS comparator ordinal is a DS follow-up,
 * not something a document may influence.
 */
export const dataTableAdapter: FocusAdapter = {
  component: "DataTable",
  interactive: true,
  render({ h, ds, id, anchored, values, state, interactive, onEvent, caption }: AdapterContext) {
    const columns = list(values.columns).map((column) => text(column));
    const sourceRows = list(values.rows).map((row) => list(row).map((cell) => text(cell)));
    const query = typeof state.query === "string" ? state.query : "";
    const sortOrder =
      typeof state.sortOrder === "object" && state.sortOrder !== null && !Array.isArray(state.sortOrder)
        ? (state.sortOrder as { [key: string]: unknown })
        : undefined;
    const sortColumn = sortOrder === undefined ? "" : text(sortOrder.column as never);
    const sortDirection = sortOrder !== undefined && sortOrder.direction === "desc" ? "desc" : "asc";
    const columnIndex = columns.indexOf(sortColumn);

    const needle = query.toLowerCase();
    const indexed = sourceRows.map((cells, index) => ({ cells, index }));
    const filtered = needle === "" ? indexed : indexed.filter((row) => row.cells.some((cell) => cell.toLowerCase().includes(needle)));
    const sorted =
      sortOrder === undefined || columnIndex < 0
        ? filtered
        : [...filtered].sort((left, right) => {
            const a = left.cells[columnIndex] ?? "";
            const b = right.cells[columnIndex] ?? "";
            const order = a < b ? -1 : a > b ? 1 : 0;
            return sortDirection === "asc" ? order : -order;
          });

    const dsColumns = columns.map((label, index) => ({
      key: `c${index}`,
      label,
      sortable: true,
      align: index === 0 ? "start" : "end",
    }));
    const dsRows = sorted.map((row) => {
      const record: { [key: string]: unknown } = { id: `r${row.index}` };
      for (const [index] of columns.entries()) record[`c${index}`] = row.cells[index] ?? "";
      return record;
    });

    const status = `${sorted.length} / ${sourceRows.length} lignes`;
    const filter = h(
      "label",
      { class: "focus-datatable__filter", key: "filter" },
      h("span", { class: "focus-datatable__filterLabel" }, "Filtrer"),
      h("input", {
        type: "search",
        class: "focus-datatable__input",
        value: query,
        placeholder: "Filtrer les options",
        "aria-label": "Filtrer les lignes du tableau",
        onInput: interactive
          ? (event: { currentTarget: { value: string } }) => onEvent("filter", event.currentTarget.value)
          : undefined,
      }),
    );

    const table = h(ds.DataTable, {
      key: "table",
      columns: dsColumns,
      rows: dsRows,
      sortable: true,
      sortBy: sortOrder === undefined || columnIndex < 0 ? undefined : { key: `c${columnIndex}`, direction: sortDirection },
      caption: caption ?? undefined,
      size: "md",
      // The DS defaults are English; the Focus layer is French, so the sorted
      // state announced to a screen reader must be French too.
      sortAscendingLabel: "Trié par ordre croissant",
      sortDescendingLabel: "Trié par ordre décroissant",
      sortNoneLabel: "Non trié",
      onSortChange: interactive
        ? (next: { key: string; direction: "asc" | "desc" } | null) => {
            // The DS cycle is asc -> desc -> none. The Focus contract has two
            // states, because "unsorted" is not a comparison a dossier can pin:
            // a third click therefore restarts at ascending instead of clearing.
            if (next === null) {
              if (columnIndex < 0) return;
              onEvent("sort", { column: columns[columnIndex], direction: "asc" });
              return;
            }
            const index = Number(next.key.replace(/^c/, ""));
            if (!Number.isInteger(index) || index < 0 || index >= columns.length) return;
            onEvent("sort", { column: columns[index], direction: next.direction });
          }
        : undefined,
    });

    return h("div", { class: "focus-datatable", "data-focus-anchor": id, id: anchorId(id, anchored) }, [
      h("div", { class: "focus-datatable__toolbar", key: "toolbar" }, [
        filter,
        h("p", { class: "focus-datatable__count", key: "count", "aria-live": "polite" }, status),
      ]),
      table,
    ]);
  },
};
