import {
  CATEGORY_LABELS,
  COMPONENTS,
  componentHref,
  groupByCategory,
  type ComponentStatus
} from "./components-catalog";
import type { Locale } from "./i18n";
import pkg from "../../package.json";

// Source unique : la version affichée dérive du package.json du docs (aligné sur
// la version du DS), pour ne plus jamais diverger (ex. v0.7.0 figé alors que le
// DS était en 0.9.0).
export const DOCS_VERSION = `v${pkg.version}`;
/** Version du DS Sentropic ciblée (dépendance épinglée). */
export const DS_VERSION = pkg.dependencies["@sentropic/design-system-themes"];

export interface DocsNavItem {
  label: string;
  href: string;
  external?: boolean;
}

export interface ComponentNavItem extends DocsNavItem {
  slug: string;
  status: ComponentStatus;
}

export interface ComponentNavGroup {
  label: string;
  items: ComponentNavItem[];
}

export interface ViewNavItem extends DocsNavItem {
  slug: string;
}

export interface ViewNavGroup {
  label: string;
  items: ViewNavItem[];
}

export interface OntologyNavItem extends DocsNavItem {
  slug: string;
  description: string;
}

interface DocsNavDefinition {
  label: Record<Locale, string>;
  href: string;
  external?: boolean;
}

// Premier niveau UNIQUE et aligné (barre horizontale = sidebar) : 5 pistes.
// Documentation regroupe fondations/tokens/thèmes/contrats/aperçu (sous-nav) ;
// Composants ouvre le catalogue ; Gabarits ouvre les assemblages réutilisables ;
// Vues ouvre les écrans métier scénarisés ; Ontologie ouvre le studio interactif.
const DOCS_TOP_NAV_DEFINITIONS: DocsNavDefinition[] = [
  { label: { fr: "Documentation", en: "Documentation" }, href: "/" },
  { label: { fr: "Composants", en: "Components" }, href: "/components" },
  { label: { fr: "Gabarits", en: "Templates" }, href: "/layouts" },
  { label: { fr: "Vues", en: "Views" }, href: "/views" },
  { label: { fr: "Ontologie", en: "Ontology" }, href: "/studio" }
];

export const DOCS_UTILITY_NAV: DocsNavItem[] = [
  {
    label: "GitHub",
    href: "https://github.com/rhanka/sent-tech-design-system",
    external: true
  }
];

// Sous-nav de la piste « Documentation » : sections de la page d'accueil.
// Contrats fusionné dans Thèmes ; l'aperçu multi-framework n'est plus dans le menu
// latéral (chaque page composant rend déjà les frameworks).
const DOCS_FOUNDATION_NAV_DEFINITIONS: DocsNavDefinition[] = [
  { label: { fr: "Vue d'ensemble", en: "Overview" }, href: "/" },
  { label: { fr: "Démarrage rapide", en: "Getting started" }, href: "/getting-started" },
  { label: { fr: "Fondations", en: "Foundations" }, href: "/#foundations" },
  { label: { fr: "Tokens", en: "Tokens" }, href: "/#tokens" },
  { label: { fr: "Thèmes", en: "Themes" }, href: "/#themes" }
];

function localizeNavItems(items: DocsNavDefinition[], locale: Locale): DocsNavItem[] {
  return items.map((item) => ({
    label: item.label[locale],
    href: item.href,
    external: item.external
  }));
}

export function buildTopNav(locale: Locale = "fr"): DocsNavItem[] {
  return localizeNavItems(DOCS_TOP_NAV_DEFINITIONS, locale);
}

export function buildFoundationNav(locale: Locale = "fr"): DocsNavItem[] {
  return localizeNavItems(DOCS_FOUNDATION_NAV_DEFINITIONS, locale);
}

export const DOCS_TOP_NAV: DocsNavItem[] = buildTopNav("fr");
export const DOCS_FOUNDATION_NAV: DocsNavItem[] = buildFoundationNav("fr");

const ROOT_LABEL: Record<Locale, string> = { fr: "Catalogue", en: "Catalog" };
const PREVIEW_LABEL: Record<Locale, string> = {
  fr: "Aperçu multi-framework",
  en: "Preview"
};
const COMPONENTS_LABEL: Record<Locale, string> = { fr: "Composants", en: "Components" };
const COMPONENT_FALLBACK_LABEL: Record<Locale, string> = { fr: "Composant", en: "Component" };
const VIEWS_LABEL: Record<Locale, string> = { fr: "Vues", en: "Views" };
const VIEW_FALLBACK_LABEL: Record<Locale, string> = { fr: "Vue", en: "View" };
const LAYOUTS_LABEL: Record<Locale, string> = { fr: "Gabarits", en: "Templates" };
const LAYOUT_FALLBACK_LABEL: Record<Locale, string> = { fr: "Gabarit", en: "Template" };
const ONTOLOGY_LABEL: Record<Locale, string> = { fr: "Ontologie", en: "Ontology" };

interface OntologyNavDefinition {
  slug: string;
  href: string;
  label: Record<Locale, string>;
  description: Record<Locale, string>;
}

/**
 * Distinct Ontology experiences kept outside the default `COMPONENTS` catalog
 * (`components-catalog.ts` must stay in exact parity with the default Svelte
 * barrel exports, while `ontology-studio` is an opt-in subpath export and
 * `OntologyExplorerShell` et al. are excluded pending framework adapters).
 *
 * All three routes serve distinct purposes:
 * - `/studio`: full-page interactive Ontology Studio backed by the pinned
 *   Mystery Sagas dataset pack (graph, reconciliation queue, cited sources,
 *   Svelte/Vue/Preact framework switcher).
 * - `/components/ontology-studio`: API and read-only embedding documentation.
 * - `/components/ontology-explorer`: three-pane explorer shell demo on a
 *   synthetic fixture (tree, entity cards, hover cards, inspector).
 *
 * Single source of truth feeding the sidebar section, `/components`, `/`, and
 * breadcrumb resolution.
 */
const DOCS_ONTOLOGY_NAV_DEFINITIONS: readonly OntologyNavDefinition[] = [
  {
    slug: "studio",
    href: "/studio",
    label: { fr: "Studio interactif", en: "Interactive Studio" },
    description: {
      fr: "Application plein écran en lecture seule sur le jeu Mystery Sagas : file de réconciliation, graphe et citations.",
      en: "Full-page read-only app on the Mystery Sagas dataset: reconciliation queue, graph and citations."
    }
  },
  {
    slug: "ontology-studio",
    href: "/components/ontology-studio",
    label: { fr: "Ontology Studio", en: "Ontology Studio" },
    description: {
      fr: "Guide d'intégration en lecture seule (Svelte, Vue, Preact), contrat de props et raccourcis clavier.",
      en: "Read-only embedding guide (Svelte, Vue, Preact), prop contract and keyboard shortcuts."
    }
  },
  {
    slug: "studio-navigator",
    href: "/components/studio-navigator",
    label: { fr: "Navigateur d’ontologie", en: "Ontology Navigator" },
    description: {
      fr: "Recherche, fiches, liens et passages dans un jardin fictif.",
      en: "Search, records, links and evidence in an invented garden."
    }
  },
  {
    slug: "ontology-explorer",
    href: "/components/ontology-explorer",
    label: { fr: "Ontology Explorer", en: "Ontology Explorer" },
    description: {
      fr: "Coquille à trois panneaux (arbre, inspecteur, cartes d'entité et survol) sur jeu synthétique.",
      en: "Three-pane shell (tree, inspector, entity cards and hover cards) on a synthetic fixture."
    }
  }
];

const ONTOLOGY_COMPONENT_LABELS: Record<string, Record<Locale, string>> = Object.fromEntries(
  DOCS_ONTOLOGY_NAV_DEFINITIONS.filter((entry) => entry.href.startsWith("/components/")).map(
    (entry) => [entry.slug, entry.label] as const
  )
);

export function buildOntologyNav(locale: Locale = "fr"): OntologyNavItem[] {
  return DOCS_ONTOLOGY_NAV_DEFINITIONS.map((entry) => ({
    slug: entry.slug,
    label: entry.label[locale],
    href: entry.href,
    description: entry.description[locale]
  }));
}

export const DOCS_ONTOLOGY_NAV: OntologyNavItem[] = buildOntologyNav("fr");

export interface LayoutNavItem extends DocsNavItem {
  slug: string;
}

export interface LayoutNavGroup {
  label: string;
  items: LayoutNavItem[];
}

interface LayoutNavDefinition {
  slug: string;
  label: Record<Locale, string>;
}

interface LayoutNavGroupDefinition {
  label: Record<Locale, string>;
  layouts: LayoutNavDefinition[];
}

interface ViewNavDefinition {
  slug: string;
  label: Record<Locale, string>;
}

interface ViewNavGroupDefinition {
  label: Record<Locale, string>;
  views: ViewNavDefinition[];
}

// Galerie de vues regroupée par DOMAINE métier (pas par marque — aucune citation
// de produit). Les gabarits analytiques génériques restent dans « Gabarits » :
// ici, on ne promeut que des écrans métier ou scénarios analytiques spécifiques.
// Source unique : alimente la sous-nav latérale « Vues » ET les libellés de fil d'Ariane.
const DOCS_VIEWS_NAV_DEFINITIONS: ViewNavGroupDefinition[] = [
  {
    label: { fr: "Analytics & BI", en: "Analytics & BI" },
    views: [
      { slug: "cohort-heatmap", label: { fr: "Cohortes & heatmap", en: "Cohort Heatmap" } },
      { slug: "conversion-funnel", label: { fr: "Entonnoir de conversion", en: "Conversion Funnel" } },
      { slug: "correlation-scatter", label: { fr: "Corrélation scatter", en: "Correlation Scatter" } },
      { slug: "import-mapping", label: { fr: "Import / mappage", en: "Data Import / Mapping" } }
    ]
  },
  {
    label: { fr: "CRM & Ventes", en: "CRM & Sales" },
    views: [
      { slug: "pipeline-crm", label: { fr: "Pipeline CRM", en: "CRM Pipeline" } },
      { slug: "kanban", label: { fr: "Tableau Kanban", en: "Kanban Board" } },
      { slug: "contacts-directory", label: { fr: "Annuaire contacts", en: "Contact Directory" } },
      { slug: "opportunity-detail", label: { fr: "Fiche opportunité", en: "Opportunity Detail" } },
      { slug: "quote-tracker", label: { fr: "Suivi des devis", en: "Quote Tracker" } },
      { slug: "lead-scoring", label: { fr: "Scoring des leads", en: "Lead Scoring" } }
    ]
  },
  {
    label: { fr: "ERP & Stock", en: "ERP & Inventory" },
    views: [
      { slug: "facture", label: { fr: "Facture client", en: "Customer Invoice" } },
      { slug: "object-page", label: { fr: "Page objet", en: "Object Page" } },
      { slug: "list-report", label: { fr: "Liste rapport", en: "List Report" } },
      { slug: "master-detail", label: { fr: "Maître-détail", en: "Master-Detail" } },
      { slug: "stock-overview", label: { fr: "Vue stock", en: "Stock Overview" } },
      { slug: "purchase-order", label: { fr: "Commandes fournisseurs", en: "Purchase Orders" } },
      { slug: "goods-receipt", label: { fr: "Réceptions de marchandises", en: "Goods Receipt" } },
      { slug: "warehouse-transfer", label: { fr: "Transferts entrepôt", en: "Warehouse Transfer" } },
      { slug: "routing-builder", label: { fr: "Gammes de fabrication", en: "Routing Builder" } }
    ]
  },
  {
    label: { fr: "Comptabilité", en: "Accounting" },
    views: [
      { slug: "balance-comptable", label: { fr: "Balance comptable", en: "Trial Balance" } },
      { slug: "factures-fournisseurs", label: { fr: "Factures fournisseurs", en: "Supplier Invoices" } },
      { slug: "rapprochement-bancaire", label: { fr: "Rapprochement bancaire", en: "Bank Reconciliation" } },
      { slug: "run-paiements", label: { fr: "Runs de paiement", en: "Payment Runs" } }
    ]
  },
  {
    label: { fr: "RH", en: "HR" },
    views: [
      { slug: "employee-directory", label: { fr: "Annuaire employés", en: "Employee Directory" } },
      { slug: "employee-profile", label: { fr: "Fiche employé", en: "Employee Profile" } },
      { slug: "leave-attendance", label: { fr: "Congés & présences", en: "Leave & Attendance" } }
    ]
  },
  {
    label: { fr: "Projet & Support", en: "Project & Support" },
    views: [
      { slug: "file-tickets", label: { fr: "File de tickets", en: "Ticket Queue" } },
      { slug: "sprint-backlog", label: { fr: "Backlog de sprint", en: "Sprint Backlog" } },
      { slug: "roadmap-timeline", label: { fr: "Roadmap timeline", en: "Roadmap Timeline" } },
      { slug: "sla-monitor", label: { fr: "Monitoring SLA", en: "SLA Monitor" } }
    ]
  },
  {
    label: { fr: "Production", en: "Manufacturing" },
    views: [
      { slug: "work-order-board", label: { fr: "Tableau des OF", en: "Work Order Board" } },
      { slug: "quality-inspection", label: { fr: "Contrôle qualité", en: "Quality Inspection" } }
    ]
  },
  {
    label: { fr: "Fondations d'application", en: "Application Shell" },
    views: [
      { slug: "app-shell", label: { fr: "App Shell", en: "App Shell" } },
      { slug: "login", label: { fr: "Connexion", en: "Sign-in" } },
      { slug: "settings", label: { fr: "Paramètres", en: "Settings" } },
      { slug: "wizard", label: { fr: "Assistant", en: "Wizard" } },
      { slug: "notification-center", label: { fr: "Centre de notifications", en: "Notification Center" } },
      { slug: "user-preferences", label: { fr: "Préférences utilisateur", en: "User Preferences" } }
    ]
  }
];

// Gabarits de mise en page groupés par type d'application.
// Source unique : alimente la sous-nav latérale « Gabarits » ET les libellés de fil d'Ariane.
const DOCS_LAYOUTS_NAV_DEFINITIONS: LayoutNavGroupDefinition[] = [
  {
    label: { fr: "Workspace applicatif", en: "Application workspace" },
    layouts: [
      { slug: "sidebar-content", label: { fr: "Sidebar + contenu", en: "Sidebar + content" } },
      { slug: "rail-nav-panel", label: { fr: "Rail + panneau de navigation", en: "Rail + nav panel" } },
      { slug: "dashboard-3-panels", label: { fr: "Dashboard 3 panneaux", en: "3-panel dashboard" } }
    ]
  },
  {
    label: { fr: "Analytique & opérationnel", en: "Analytics & operational" },
    layouts: [
      { slug: "analytics-grid", label: { fr: "Grille analytique", en: "Analytics grid" } },
      { slug: "list-event-feed", label: { fr: "Liste + flux d'événements", en: "List + event feed" } }
    ]
  },
  {
    label: { fr: "Site public", en: "Public site" },
    layouts: [
      { slug: "marketing-fullwidth", label: { fr: "Site marketing pleine largeur", en: "Full-width marketing site" } }
    ]
  },
  {
    label: { fr: "Écrans applicatifs", en: "Application screens" },
    layouts: [
      { slug: "login", label: { fr: "Connexion", en: "Login" } },
      { slug: "dashboard", label: { fr: "Tableau de bord", en: "Dashboard" } },
      { slug: "settings", label: { fr: "Paramètres", en: "Settings" } },
      { slug: "profile", label: { fr: "Profil", en: "Profile" } },
      { slug: "not-found", label: { fr: "Page introuvable (404)", en: "Not found (404)" } }
    ]
  }
];

// Libellés de fil d'Ariane pour les gabarits.
const LAYOUT_LABELS: Record<string, Record<Locale, string>> = Object.fromEntries(
  DOCS_LAYOUTS_NAV_DEFINITIONS.flatMap((group) =>
    group.layouts.map((layout) => [layout.slug, layout.label] as const)
  )
);

export function buildLayoutsNav(locale: Locale = "fr"): LayoutNavGroup[] {
  return DOCS_LAYOUTS_NAV_DEFINITIONS.map((group) => ({
    label: group.label[locale],
    items: group.layouts.map((layout) => ({
      label: layout.label[locale],
      href: `/layouts/${layout.slug}`,
      slug: layout.slug
    }))
  }));
}

// Libellés de fil d'Ariane dérivés de la même source que la sous-nav.
const VIEW_LABELS: Record<string, Record<Locale, string>> = Object.fromEntries(
  DOCS_VIEWS_NAV_DEFINITIONS.flatMap((group) =>
    group.views.map((view) => [view.slug, view.label] as const)
  )
);

export function buildViewsNav(locale: Locale = "fr"): ViewNavGroup[] {
  return DOCS_VIEWS_NAV_DEFINITIONS.map((group) => ({
    label: group.label[locale],
    items: group.views.map((view) => ({
      label: view.label[locale],
      href: `/views/${view.slug}`,
      slug: view.slug
    }))
  }));
}

export function buildComponentNavGroups(locale: Locale = "fr"): ComponentNavGroup[] {
  return groupByCategory(COMPONENTS).map((group) => ({
    label: CATEGORY_LABELS[group.category][locale],
    items: group.components.map((component) => ({
      label: component.name,
      href: componentHref(component),
      slug: component.slug,
      status: component.status
    }))
  }));
}

/**
 * Diagram pages that document a FAMILY rather than a component, and so are
 * deliberately absent from the components catalog: the index gate
 * (`@sentropic/design-system-component-index`) refuses a catalog row that no
 * Svelte barrel exports, and a docs page is not a component.
 *
 * They stay reachable through a supplementary list, linked from the overview
 * page (`/components/diagram-scene-figure`, section « Familles ») and from no
 * other navigation entry. `diagram-coverage.test.ts` holds the overview page
 * to linking every one of them.
 *
 * `diagram-process` is deliberately absent: the `process@1` swimlane model was
 * never validated and was unpublished on the owner's request (21/12). Its route
 * is deleted outright (404), linked from no list.
 */
const DOCS_DIAGRAM_FAMILIES: readonly { slug: string; label: Record<Locale, string> }[] = [
  { slug: "diagram-sequence", label: { fr: "Diagramme de séquence", en: "Sequence diagram" } },
  { slug: "diagram-architecture", label: { fr: "Diagramme d'architecture", en: "Architecture diagram" } },
  { slug: "diagram-archimate", label: { fr: "Diagramme ArchiMate", en: "ArchiMate diagram" } },
  { slug: "diagram-erd", label: { fr: "Diagramme entité-relation", en: "Entity-relationship diagram" } },
  { slug: "diagram-dataflow", label: { fr: "Diagramme de flux de données", en: "Data flow diagram" } }
];

const DIAGRAM_FAMILY_LABELS: Record<string, Record<Locale, string>> = Object.fromEntries(
  DOCS_DIAGRAM_FAMILIES.map((family) => [family.slug, family.label] as const)
);

export function buildDiagramFamilyNav(locale: Locale = "fr"): DocsNavItem[] {
  return DOCS_DIAGRAM_FAMILIES.map((family) => ({
    label: family.label[locale],
    href: `/components/${family.slug}`
  }));
}

export function resolveBreadcrumb(pathname: string, locale: Locale = "fr"): DocsNavItem[] {
  if (pathname === "/") {
    return [{ label: ROOT_LABEL[locale], href: "/" }];
  }

  if (pathname === "/preview") {
    return [
      { label: ROOT_LABEL[locale], href: "/" },
      { label: PREVIEW_LABEL[locale], href: "/preview" }
    ];
  }

  if (pathname === "/components") {
    return [
      { label: ROOT_LABEL[locale], href: "/" },
      { label: COMPONENTS_LABEL[locale], href: "/components" }
    ];
  }

  if (pathname.startsWith("/components/")) {
    const slug = pathname.split("/").filter(Boolean).at(-1);
    const component = COMPONENTS.find(
      (entry) => entry.slug === slug || entry.groupSlug === slug
    );
    const pageLabel =
      slug === undefined
        ? undefined
        : ONTOLOGY_COMPONENT_LABELS[slug]?.[locale] ?? DIAGRAM_FAMILY_LABELS[slug]?.[locale];

    return [
      { label: ROOT_LABEL[locale], href: "/" },
      { label: COMPONENTS_LABEL[locale], href: "/components" },
      {
        label: component?.name ?? pageLabel ?? COMPONENT_FALLBACK_LABEL[locale],
        href: pathname
      }
    ];
  }

  if (pathname === "/views") {
    return [
      { label: ROOT_LABEL[locale], href: "/" },
      { label: VIEWS_LABEL[locale], href: "/views" }
    ];
  }

  if (pathname.startsWith("/views/")) {
    const slug = pathname.split("/").filter(Boolean).at(-1);
    return [
      { label: ROOT_LABEL[locale], href: "/" },
      { label: VIEWS_LABEL[locale], href: "/views" },
      {
        label: VIEW_LABELS[slug ?? ""]?.[locale] ?? slug ?? VIEW_FALLBACK_LABEL[locale],
        href: pathname
      }
    ];
  }

  if (pathname === "/layouts") {
    return [
      { label: ROOT_LABEL[locale], href: "/" },
      { label: LAYOUTS_LABEL[locale], href: "/layouts" }
    ];
  }

  if (pathname.startsWith("/layouts/")) {
    const slug = pathname.split("/").filter(Boolean).at(-1);
    return [
      { label: ROOT_LABEL[locale], href: "/" },
      { label: LAYOUTS_LABEL[locale], href: "/layouts" },
      {
        label: LAYOUT_LABELS[slug ?? ""]?.[locale] ?? slug ?? LAYOUT_FALLBACK_LABEL[locale],
        href: pathname
      }
    ];
  }

  if (pathname === "/studio") {
    return [
      { label: ROOT_LABEL[locale], href: "/" },
      { label: ONTOLOGY_LABEL[locale], href: "/studio" }
    ];
  }

  return [{ label: ROOT_LABEL[locale], href: "/" }];
}
