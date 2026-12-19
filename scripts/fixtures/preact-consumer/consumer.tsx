// Registry-resolved Preact consumer of the packed tarball.
//
// Copied next to the installed node_modules by scripts/smoke-pack.mjs and
// type-checked by scripts/smoke-pack-preact-consumer.mjs, which also refuses
// any file resolved outside this directory: the only code this file may see is
// what npm installed from the registry.
import {
  AppShell,
  Button,
  Hero,
  type HeroProps,
  ListReportPage,
  ObjectPage,
  SideNav,
  ThemeProvider,
  type ListReportPageColumn,
  type ListReportPageNavItem,
  type ListReportPageRow,
  type ObjectPageBreadcrumbItem,
  type ObjectPageEntityStatusTone,
  type ObjectPageField,
  type ObjectPageKpi,
} from "@sentropic/design-system-preact";
import "@sentropic/design-system-preact/styles.css";

const hero: HeroProps = { size: "compact", title: "Factures", actions: <Button>Créer</Button> };
export const site = (
  <AppShell variant="site" topChrome={<header>Sentropic</header>}>
    <Hero {...hero}>Vue d'ensemble</Hero>
  </AppShell>
);

const columns: ListReportPageColumn[] = [
  { key: "id", label: "Référence", sortable: true },
  { key: "amount", label: "Montant", align: "end" },
];
const rows: ListReportPageRow[] = [{ id: "F-2026-001", amount: "12 400 €" }];
const navItems: ListReportPageNavItem[] = [{ label: "Vue d'ensemble", href: "/", active: true }];

// The two screens must be usable exactly as the React/Svelte ports are: plain
// props, no cast, no framework import in this file beyond the package itself.
export const listReport = (
  <ListReportPage
    appTitle="Sentropic"
    pageTitle="Factures"
    primaryAction="Créer"
    navItems={navItems}
    columns={columns}
    rows={rows}
    onprimaryaction={() => {}}
    onsearch={(query: string) => query.trim()}
  />
);

const breadcrumb: ObjectPageBreadcrumbItem[] = [{ label: "Factures", href: "/" }, { label: "F-2026-001" }];
const tone: ObjectPageEntityStatusTone = "success";
const kpis: ObjectPageKpi[] = [{ label: "Montant", value: "12 400", unit: "€" }];
const fields: ObjectPageField[] = [{ key: "Client", value: "Forge" }];

export const objectPage = (
  <ObjectPage
    breadcrumb={breadcrumb}
    entityTitle="F-2026-001"
    entityStatus={{ label: "Payée", tone }}
    primaryAction="Relancer"
    secondaryAction="Annuler"
    kpis={kpis}
    fieldsTitle="Détails"
    fields={fields}
    relatedTitle="Lignes"
    relatedColumns={columns}
    relatedRows={rows}
    onprimaryaction={() => {}}
    onsecondaryaction={() => {}}
  />
);

// The theme provider and a leaf component type-check against the packed
// declarations, including the stylesheet import above.
export const themed = (
  <ThemeProvider namespace="st">
    <SideNav items={navItems} />
    <Button variant="primary">Valider</Button>
  </ThemeProvider>
);

// A prop the contract does not allow must fail: `pageTitle` is required and
// `rows` is a list of objects, not a string. Both lines are compile-time
// assertions, not runtime ones.
// @ts-expect-error pageTitle is required by the Svelte baseline contract.
export const missingTitle = <ListReportPage columns={columns} rows={rows} />;
// @ts-expect-error rows carries objects, not strings.
export const wrongRows = <ListReportPage pageTitle="Factures" columns={columns} rows={["a"]} />;
