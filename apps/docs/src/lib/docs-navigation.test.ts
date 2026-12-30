import { describe, expect, it } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { COMPONENTS } from "./components-catalog";
import {
  DOCS_FOUNDATION_NAV,
  DOCS_TOP_NAV,
  DOCS_VERSION,
  buildFoundationNav,
  buildComponentNavGroups,
  buildDiagramFamilyNav,
  buildOntologyNav,
  buildViewsNav,
  buildTopNav,
  resolveBreadcrumb
} from "./docs-navigation";

describe("docs navigation model", () => {
  it("keeps the component catalog aligned with public Svelte exports", () => {
    const publicIndexPath = fileURLToPath(
      new URL("../../../../packages/components-svelte/src/lib/index.ts", import.meta.url)
    );
    const indexSource = readFileSync(
      publicIndexPath,
      "utf8"
    );
    const publicManifest = JSON.parse(readFileSync(new URL("../../../../packages/components-svelte/package.json", import.meta.url), "utf8"));
    const subpathComponents = ["rich-text-editor", "presence-badge", "diagram-view"].flatMap((subpath) => {
      expect(publicManifest.exports[`./${subpath}`]?.svelte).toBeDefined();
      const source = readFileSync(new URL(`../../../../packages/components-svelte/src/lib/${subpath}/index.ts`, import.meta.url), "utf8");
      const namedExports = [...source.matchAll(/export \{([^}]+)\}/g)]
        .flatMap((match) => match[1].split(",").map((name) => name.trim()));
      return [...source.matchAll(/import (\w+) from ["'][^"']+\.svelte["']/g)]
        .map((match) => match[1]).filter((name) => namedExports.includes(name));
    });
    const exportedComponents = [...indexSource.matchAll(/export \{ default as (\w+) \}/g)]
      .map((match) => match[1]).concat(subpathComponents)
      // ThemeProvider = primitive infra ; GraphLegend = compagnon de ForceGraph
      // (légende du graphe, documentée avec le composant graphe) ; AppShell +
      // IdentityButton = chrome applicatif infra (ex-paquet app-shell), pas des
      // briques catalogue autonomes.
      .filter(
        (name) =>
          name !== "ThemeProvider" &&
          name !== "GraphLegend" &&
          name !== "AppShell" &&
          name !== "NavShell" &&
          name !== "NavRail" &&
          name !== "NavDrawer" &&
          name !== "ContextPanel" &&
          name !== "UtilityPanel" &&
          name !== "IdentityButton" &&
          // Gabarits d'application — documentés dans /layouts, pas dans le catalogue composants
          name !== "Dashboard" &&
          name !== "KanbanBoard" &&
          name !== "ListReportPage" &&
          name !== "MasterDetail" &&
          name !== "ObjectPage" &&
          name !== "Wizard" &&
          // Review kit (DS-3..DS-5) — entrées catalogue / documentation livrées en DS-7
          name !== "CommentAuthorship" &&
          name !== "CommentComposer" &&
          name !== "CommentLayer" &&
          name !== "CommentPin" &&
          name !== "CommentThread" &&
          name !== "OrphanList" &&
          name !== "ReviewModeToggle" &&
          name !== "ThreadPanel" &&
          // Survey kit (S-1..S-4) — entrées catalogue / documentation livrées en S-5
          name !== "LikertScale" &&
          name !== "SurveyForm" &&
          name !== "SurveyNav" &&
          name !== "SurveyPrivacyNotice" &&
          name !== "SurveyQuestionCard" &&
          name !== "SurveyResults" &&
          // Ontology Explorer (design §1) — page de démonstration livrée au lot 1,
          // entrées catalogue et cartes de contrat livrées avec les adaptateurs :
          // le générateur d'index exige une parité mesurée que le lot 1 n'a pas.
          name !== "EntityCard" &&
          name !== "EntityInspector" &&
          name !== "ExplorerTree" &&
          name !== "HoverCard" &&
          name !== "OntologyExplorerShell"
      )
      .sort();
    const catalogComponents = COMPONENTS.map((component) => component.name).sort();

    // GD-DATAVIZ-DOCS lot 1: the catalog also carries documented dataviz
    // adapters, which are not DS natives. The guard keeps its original force
    // (no native dropped) and pins the adapter extension exactly.
    const datavizNames = [
      "UrlSync",
      "WebFrame",
      "TimeSeriesLineChart",
      "ScoreCard (dataviz)",
      "DataImage (dataviz)",
      "DashboardGrid (dataviz)"
    ];
    const nativeCatalog = catalogComponents.filter((name) => !datavizNames.includes(name));
    // A docs PAGE is not a component: family pages (`diagram-architecture`) are
    // reachable through `buildDiagramFamilyNav`, not through this catalog, and
    // the component-index generator refuses a row no Svelte barrel exports.
    expect(nativeCatalog).toEqual(exportedComponents);
    for (const name of datavizNames) {
      const entry = COMPONENTS.find((component) => component.name === name);
      expect(entry, `dataviz catalog entry missing: ${name}`).toBeDefined();
      expect(entry?.status).toBe("documented");
      expect(entry?.category).toBe("data");
    }
    expect(COMPONENTS.every((component) => component.status === "documented")).toBe(true);
  });

  it("aligns the top nav to a single first level (Documentation/Composants/Gabarits/Vues/Ontologie)", () => {
    expect(DOCS_VERSION).toMatch(/^v\d+\.\d+\.\d+$/);
    expect(DOCS_TOP_NAV.map((item) => item.label)).toEqual([
      "Documentation",
      "Composants",
      "Gabarits",
      "Vues",
      "Ontologie"
    ]);
    expect(DOCS_TOP_NAV.map((item) => item.href)).toEqual([
      "/",
      "/components",
      "/layouts",
      "/views",
      "/studio"
    ]);
  });

  it("surfaces the Studio, Navigator, and Explorer in ontology navigation", () => {
    const frOntology = buildOntologyNav("fr");
    const enOntology = buildOntologyNav("en");
    expect(frOntology.map((item) => item.href)).toEqual([
      "/studio",
      "/components/ontology-studio",
      "/components/studio-navigator",
      "/components/ontology-explorer"
    ]);
    expect(frOntology.map((item) => item.label)).toEqual([
      "Studio interactif",
      "Ontology Studio",
      "Navigateur d’ontologie",
      "Ontology Explorer"
    ]);
    expect(enOntology.map((item) => item.label)).toEqual([
      "Interactive Studio",
      "Ontology Studio",
      "Ontology Navigator",
      "Ontology Explorer"
    ]);
    expect(frOntology.every((item) => item.description.length > 0)).toBe(true);
    expect(enOntology.every((item) => item.description.length > 0)).toBe(true);

    // Sidebar, /components, and home page all consume buildOntologyNav.
    const layout = readFileSync(new URL("../routes/+layout.svelte", import.meta.url), "utf8");
    const componentsPage = readFileSync(new URL("../routes/components/+page.svelte", import.meta.url), "utf8");
    const homePage = readFileSync(new URL("../routes/+page.svelte", import.meta.url), "utf8");
    expect(layout).toContain("buildOntologyNav");
    expect(componentsPage).toContain("buildOntologyNav");
    expect(homePage).toContain("buildOntologyNav");
    expect(homePage).toContain('href="/studio"');

    expect(resolveBreadcrumb("/components/studio-navigator", "en").at(-1)?.label).toBe("Ontology Navigator");
    expect(resolveBreadcrumb("/components/ontology-studio", "en").at(-1)?.label).toBe("Ontology Studio");
    expect(resolveBreadcrumb("/components/ontology-explorer", "en").at(-1)?.label).toBe("Ontology Explorer");
    expect(resolveBreadcrumb("/studio", "fr").map((item) => item.label)).toEqual([
      "Catalogue",
      "Ontologie"
    ]);
    expect(resolveBreadcrumb("/studio", "en").map((item) => item.label)).toEqual([
      "Catalog",
      "Ontology"
    ]);
    // Every breadcrumb must have a unique href (layout keys `{#each breadcrumbs as crumb (crumb.href)}`).
    for (const path of ["/studio", "/components/ontology-studio", "/components/ontology-explorer"]) {
      const hrefs = resolveBreadcrumb(path, "fr").map((item) => item.href);
      expect(new Set(hrefs).size).toBe(hrefs.length);
    }
  });

  it("localizes top and side navigation labels", () => {
    expect(buildTopNav("en").map((item) => item.label)).toEqual([
      "Documentation",
      "Components",
      "Templates",
      "Views",
      "Ontology"
    ]);

    expect(buildFoundationNav("fr").map((item) => item.label)).toEqual([
      "Vue d'ensemble",
      "Démarrage rapide",
      "Fondations",
      "Tokens",
      "Thèmes"
    ]);
    expect(buildFoundationNav("en").map((item) => item.label)).toEqual([
      "Overview",
      "Getting started",
      "Foundations",
      "Tokens",
      "Themes"
    ]);
  });

  it("keeps the Documentation sub-nav to page sections (Contrats fusionné dans Thèmes, Aperçu hors menu)", () => {
    expect(buildFoundationNav("fr").map((item) => item.href)).toEqual([
      "/",
      "/getting-started",
      "/#foundations",
      "/#tokens",
      "/#themes"
    ]);
    // Aperçu multi-framework + Contrats retirés du menu latéral (demande user).
    expect(buildFoundationNav("fr").some((item) => item.href === "/preview")).toBe(false);
    expect(buildFoundationNav("fr").some((item) => item.href === "/#contracts")).toBe(false);
    expect(DOCS_FOUNDATION_NAV.map((item) => item.label)).toEqual([
      "Vue d'ensemble",
      "Démarrage rapide",
      "Fondations",
      "Tokens",
      "Thèmes"
    ]);
  });

  it("groups the views gallery by business domain, free of product citations", () => {
    const groups = buildViewsNav("fr");
    expect(groups.map((group) => group.label)).toEqual([
      "Analytics & BI",
      "CRM & Ventes",
      "ERP & Stock",
      "Comptabilité",
      "RH",
      "Projet & Support",
      "Production",
      "Fondations d'application"
    ]);

    const items = groups.flatMap((group) => group.items);
    expect(items.length).toBeGreaterThan(0);
    expect(items.every((item) => item.href === `/views/${item.slug}`)).toBe(true);
    expect(items.map((item) => item.slug)).not.toEqual(expect.arrayContaining(["dashboard", "analytics-overview", "data-explorer"]));

    // Aucune marque/produit dans les libellés de vues (fr + en).
    const haystack = JSON.stringify(buildViewsNav("fr")) + JSON.stringify(buildViewsNav("en"));
    expect(/odoo|jira|salesforce|hubspot/i.test(haystack)).toBe(false);
  });

  it("drops the dedicated React surface in favour of the framework switcher", () => {
    const reactRoute = fileURLToPath(new URL("../routes/react/+page.svelte", import.meta.url));

    expect(existsSync(reactRoute)).toBe(false);
    expect(DOCS_TOP_NAV.some((item) => item.href === "/react")).toBe(false);
    expect(DOCS_FOUNDATION_NAV.some((item) => item.href === "/react")).toBe(false);
    expect(resolveBreadcrumb("/react").map((item) => item.label)).toEqual(["Catalogue"]);
  });

  it("builds a side navigation entry for every exported component", () => {
    const groups = buildComponentNavGroups();
    const items = groups.flatMap((group) => group.items);

    expect(groups.length).toBeGreaterThan(0);
    expect(items).toHaveLength(COMPONENTS.length);
    expect(items.every((item) => item.href.startsWith("/components/"))).toBe(true);
  });

  it("localizes component group labels and breadcrumbs", () => {
    expect(buildComponentNavGroups("en").map((group) => group.label)).toContain("Forms");
    expect(buildComponentNavGroups("fr").map((group) => group.label)).toContain("Formulaires");
    expect(resolveBreadcrumb("/preview", "en").map((item) => item.label)).toEqual([
      "Catalog",
      "Preview"
    ]);
  });

  it("resolves breadcrumbs for the catalogue and component pages", () => {
    expect(resolveBreadcrumb("/").map((item) => item.label)).toEqual(["Catalogue"]);
    expect(resolveBreadcrumb("/components/button").map((item) => item.label)).toEqual([
      "Catalogue",
      "Composants",
      "Button"
    ]);
  });

  it("reaches the diagram family pages through the supplementary list, outside the catalog", () => {
    // A family page is a page, not a component: the catalog cannot carry it
    // (the component-index generator refuses an unexported row), so the
    // overview page's « Familles » list is what keeps it reachable.
    const families = buildDiagramFamilyNav("fr");
    expect(families.map((item) => item.href)).toEqual([
      "/components/diagram-sequence",
      "/components/diagram-architecture",
      "/components/diagram-archimate",
      "/components/diagram-erd",
      "/components/diagram-dataflow"
    ]);
    expect(families.map((item) => item.label)).toEqual([
      "Diagramme de séquence",
      "Diagramme d'architecture",
      "Diagramme ArchiMate",
      "Diagramme entité-relation",
      "Diagramme de flux de données"
    ]);
    expect(buildDiagramFamilyNav("en").map((item) => item.label)).toEqual([
      "Sequence diagram",
      "Architecture diagram",
      "ArchiMate diagram",
      "Entity-relationship diagram",
      "Data flow diagram"
    ]);
    // The never-validated process@1 model was unpublished on the owner's
    // request (21/12): its route is deleted (404) and linked from no list.
    expect(families.map((item) => item.href)).not.toContain("/components/diagram-process");
    expect(families[0]?.external).toBeUndefined();

    const catalogued = COMPONENTS.map((component) => `/components/${component.slug}`);
    expect(catalogued).not.toContain("/components/diagram-architecture");

    expect(resolveBreadcrumb("/components/diagram-architecture").map((item) => item.label)).toEqual([
      "Catalogue",
      "Composants",
      "Diagramme d'architecture"
    ]);
    expect(resolveBreadcrumb("/components/diagram-architecture", "en")[2]?.label).toBe("Architecture diagram");
    // An unknown component path keeps the generic fallback.
    expect(resolveBreadcrumb("/components/not-a-component").map((item) => item.label)).toEqual([
      "Catalogue",
      "Composants",
      "Composant"
    ]);
  });
});
