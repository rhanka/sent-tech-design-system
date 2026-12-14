// One screen definition, rendered by both fixtures of the parity check: the
// Preact screens (packages/components-preact/dist) and the Svelte baselines
// (packages/components-svelte/src/lib). Every value is identical on purpose -
// a geometry difference must come from the DOM or the CSS, never from the
// data - and every string is the real French copy the DSFR/Svelte screens use,
// so text metrics are comparable.
export const listReportProps = {
  appTitle: "Sentropic",
  pageTitle: "Factures",
  primaryAction: "Créer",
  secondaryAction: "Exporter",
  searchLabel: "Rechercher",
  searchPlaceholder: "Rechercher…",
  filterBarLabel: "Filtres actifs",
  navItems: [
    { label: "Vue d'ensemble", href: "/", active: true },
    { label: "Détails", href: "/details" },
    { label: "Réglages", href: "/reglages" },
  ],
  filters: [
    { field: "Client", operator: "=", value: "Forge" },
    { field: "Statut", operator: "=", value: "Payée" },
  ],
  columns: [
    { key: "id", label: "Référence", sortable: true },
    { key: "client", label: "Client" },
    { key: "amount", label: "Montant", align: "end" },
  ],
  rows: [
    { id: "F-2026-001", client: "Forge", amount: "12 400 €" },
    { id: "F-2026-002", client: "Mistral", amount: "8 950 €" },
    { id: "F-2026-003", client: "Sentropic", amount: "4 200 €" },
    { id: "F-2026-004", client: "Atelier Nord", amount: "1 150 €" },
  ],
  onprimaryaction() {},
  onsearch() {},
};

export const objectPageProps = {
  breadcrumb: [
    { label: "Factures", href: "/factures" },
    { label: "F-2026-001", current: true },
  ],
  entityTitle: "F-2026-001",
  entityStatus: { label: "Payée", tone: "success" },
  primaryAction: "Relancer",
  secondaryAction: "Annuler",
  kpis: [
    { label: "Montant", value: "12 400", unit: "€" },
    { label: "Échéance", value: "14/01/2027" },
    { label: "Lignes", value: "3" },
  ],
  fieldsTitle: "Détails",
  fields: [
    { key: "Client", value: "Forge" },
    { key: "Contrat", value: "C-2025-118" },
    { key: "Devise", value: "EUR" },
    { key: "Statut", value: "Payée" },
  ],
  relatedTitle: "Lignes",
  relatedColumns: [
    { key: "id", label: "Ligne" },
    { key: "label", label: "Prestation" },
    { key: "amount", label: "Montant", align: "end" },
  ],
  relatedRows: [
    { id: "L1", label: "Audit", amount: "4 000 €" },
    { id: "L2", label: "Design", amount: "8 400 €" },
  ],
  onprimaryaction() {},
  onsecondaryaction() {},
};
