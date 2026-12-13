import type { HTMLAttributes } from "preact";
import { useState } from "preact/hooks";
import { Button } from "./Button.js";
import { classNames } from "./classNames.js";
import { DataTable } from "./DataTable.js";
import { FilterBar } from "./FilterBar.js";
import { FilterPill } from "./FilterPill.js";
import { Search } from "./Search.js";
import { SideNav, type SideNavItem } from "./SideNav.js";
import { useValue } from "./signals.js";
import type { MaybeSignal } from "./signals.js";

export type ListReportPageNavItem = SideNavItem;

export interface ListReportPageColumn {
  key: string;
  label: string;
  sortable?: boolean;
  align?: "start" | "center" | "end";
  width?: string;
}

export interface ListReportPageRow {
  id: string;
  [key: string]: unknown;
}

export interface ListReportPageFilter {
  field: string;
  value: string;
  operator?: string;
}

export interface ListReportPageAction {
  value: string;
  label: string;
  danger?: boolean;
}

export type ListReportPageProps = Omit<HTMLAttributes<HTMLDivElement>, "className"> & {
  appTitle?: string;
  /** Plain value, or a signal in the Preact build (read at the edge). */
  navItems?: MaybeSignal<ListReportPageNavItem[]>;
  pageTitle: string;
  primaryAction?: string;
  secondaryAction?: string;
  searchLabel?: string;
  searchPlaceholder?: string;
  filterBarLabel?: string;
  /** Plain value, or a signal in the Preact build (read at the edge). */
  filters?: MaybeSignal<ListReportPageFilter[]>;
  columns: ListReportPageColumn[];
  /** Plain value, or a signal in the Preact build (read at the edge). */
  rows?: MaybeSignal<ListReportPageRow[]>;
  /** Forwarded to the DataTable: absent, every row renders (Svelte render). */
  pageSize?: number;
  /**
   * Declared by the Svelte screen and by the React/Vue ports, rendered by
   * none of them: the list of actions a row could carry, kept for API parity.
   */
  rowActions?: ListReportPageAction[];
  rowActionsLabel?: string;
  onprimaryaction?: () => void;
  onsearch?: (q: string) => void;
  /** A signal is accepted in the Preact build; the React emission keeps `string`. */
  className?: MaybeSignal<string>;
};

export function ListReportPage({
  appTitle,
  navItems: navItemsInput,
  pageTitle,
  primaryAction,
  secondaryAction,
  searchLabel,
  searchPlaceholder = "Rechercher…",
  filterBarLabel = "Filtres actifs",
  filters: filtersInput,
  columns,
  rows: rowsInput,
  pageSize,
  // Declared by the Svelte screen and by the React/Vue ports, rendered by none
  // of them (no handler exists to fire). Destructured so a caller passing them
  // never spreads an array onto the div; kept in the type for API parity.
  rowActions: _rowActions,
  rowActionsLabel: _rowActionsLabel,
  onprimaryaction,
  onsearch,
  className,
  ...rest
}: ListReportPageProps) {
  const navItems = useValue(navItemsInput) ?? [];
  const filters = useValue(filtersInput) ?? [];
  const rows = useValue(rowsInput) ?? [];
  const [searchValue, setSearchValue] = useState("");

  function handleSearch(value: string) {
    setSearchValue(value);
    onsearch?.(value);
  }

  return (
    <div {...rest} className={classNames("st-lrp", className)}>
      <header className="st-lrp__header">
        <span className="st-lrp__appTitle">{appTitle}</span>
      </header>
      <div className="st-lrp__body">
        {navItems.length > 0 ? (
          <aside className="st-lrp__aside">
            <SideNav items={navItems} />
          </aside>
        ) : null}
        <main className="st-lrp__main">
          <div className="st-lrp__titlebar">
            <h1 className="st-lrp__pageTitle">{pageTitle}</h1>
            <div className="st-lrp__titleActions">
              {secondaryAction ? <Button variant="secondary">{secondaryAction}</Button> : null}
              {primaryAction ? <Button variant="primary" onClick={onprimaryaction}>{primaryAction}</Button> : null}
            </div>
          </div>
          <div className="st-lrp__toolbar">
            <Search
              label={searchLabel}
              placeholder={searchPlaceholder}
              value={searchValue}
              fluid
              onChange={(event) => handleSearch(event.currentTarget.value)}
              onClear={() => handleSearch("")}
            />
            {filters.length > 0 ? (
              <FilterBar label={filterBarLabel}>
                {filters.map((filter) => (
                  <FilterPill
                    key={`${filter.field}-${filter.operator ?? ""}-${filter.value}`}
                    field={filter.field}
                    value={filter.value}
                    operator={filter.operator}
                  />
                ))}
              </FilterBar>
            ) : null}
          </div>
          <DataTable<ListReportPageRow> columns={columns} rows={rows} pageSize={pageSize} />
        </main>
      </div>
    </div>
  );
}

ListReportPage.displayName = "ListReportPage";
