import type { HTMLAttributes } from "preact";
import { Badge } from "./Badge.js";
import { Breadcrumb } from "./Breadcrumb.js";
import { Button } from "./Button.js";
import { classNames } from "./classNames.js";
import { DataTable } from "./DataTable.js";
import { useValue } from "./signals.js";
import type { MaybeSignal } from "./signals.js";

export interface ObjectPageBreadcrumbItem {
  label: string;
  href?: string;
}

export interface ObjectPageKpi {
  label: string;
  value: string;
  /** Svelte screen: unit rendered next to the value. */
  unit?: string;
}

export interface ObjectPageField {
  key: string;
  value: string;
}

export interface ObjectPageColumn {
  key: string;
  label: string;
  sortable?: boolean;
  align?: "start" | "center" | "end";
  width?: string;
}

export interface ObjectPageRow {
  id: string;
  [key: string]: unknown;
}

export type ObjectPageEntityStatusTone = "neutral" | "info" | "success" | "warning" | "error";

export interface ObjectPageEntityStatus {
  label: string;
  tone: ObjectPageEntityStatusTone;
}

export type ObjectPageProps = Omit<HTMLAttributes<HTMLDivElement>, "className"> & {
  /** Plain value, or a signal in the Preact build (read at the edge). */
  breadcrumb?: MaybeSignal<ObjectPageBreadcrumbItem[]>;
  entityTitle: string;
  entityStatus?: ObjectPageEntityStatus;
  primaryAction?: string;
  secondaryAction?: string;
  /** Plain value, or a signal in the Preact build (read at the edge). */
  kpis?: MaybeSignal<ObjectPageKpi[]>;
  fieldsTitle?: string;
  /** Plain value, or a signal in the Preact build (read at the edge). */
  fields?: MaybeSignal<ObjectPageField[]>;
  relatedTitle?: string;
  relatedColumns?: ObjectPageColumn[];
  /** Plain value, or a signal in the Preact build (read at the edge). */
  relatedRows?: MaybeSignal<ObjectPageRow[]>;
  onprimaryaction?: () => void;
  onsecondaryaction?: () => void;
  /** A signal is accepted in the Preact build; the React emission keeps `string`. */
  className?: MaybeSignal<string>;
};

export function ObjectPage({
  breadcrumb: breadcrumbInput,
  entityTitle,
  entityStatus,
  primaryAction,
  secondaryAction,
  kpis: kpisInput,
  fieldsTitle,
  fields: fieldsInput,
  relatedTitle,
  relatedColumns = [],
  relatedRows: relatedRowsInput,
  onprimaryaction,
  onsecondaryaction,
  className,
  ...rest
}: ObjectPageProps) {
  const breadcrumb = useValue(breadcrumbInput) ?? [];
  const kpis = useValue(kpisInput) ?? [];
  const fields = useValue(fieldsInput) ?? [];
  const relatedRows = useValue(relatedRowsInput) ?? [];

  return (
    <div {...rest} className={classNames("st-op", className)}>
      {breadcrumb.length > 0 ? <Breadcrumb items={breadcrumb} /> : null}

      <div className="st-op__header">
        <div className="st-op__titleRow">
          <h1 className="st-op__title">{entityTitle}</h1>
          {entityStatus ? <Badge tone={entityStatus.tone}>{entityStatus.label}</Badge> : null}
        </div>
        <div className="st-op__actions">
          {secondaryAction ? (
            <Button variant="secondary" onClick={onsecondaryaction}>{secondaryAction}</Button>
          ) : null}
          {primaryAction ? <Button variant="primary" onClick={onprimaryaction}>{primaryAction}</Button> : null}
        </div>
      </div>

      {kpis.length > 0 ? (
        <div className="st-op__kpi-row">
          {kpis.map((kpi, index) => (
            <div key={index} className="st-op__kpi">
              <span className="st-op__kpiLabel">{kpi.label}</span>
              <span className="st-op__kpiValue">
                {kpi.value}
                {kpi.unit ? <span className="st-op__kpiUnit"> {kpi.unit}</span> : null}
              </span>
            </div>
          ))}
        </div>
      ) : null}

      {fields.length > 0 ? (
        <div className="st-op__fields">
          {fieldsTitle ? <h2 className="st-op__sectionTitle">{fieldsTitle}</h2> : null}
          <dl className="st-op__dl">
            {fields.map((field, index) => (
              <div key={index} className="st-op__dlRow">
                <dt className="st-op__dt">{field.key}</dt>
                <dd className="st-op__dd">{field.value}</dd>
              </div>
            ))}
          </dl>
        </div>
      ) : null}

      {relatedColumns.length > 0 ? (
        <div className="st-op__related">
          {relatedTitle ? <h2 className="st-op__sectionTitle">{relatedTitle}</h2> : null}
          <DataTable<ObjectPageRow> columns={relatedColumns} rows={relatedRows} />
        </div>
      ) : null}
    </div>
  );
}

ObjectPage.displayName = "ObjectPage";
