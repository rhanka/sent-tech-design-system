// Every diagram family the design system registers needs a page on the site.
//
// The registry below is the shipped one (`m3ProfileRegistry`), so a family
// added to `@sentropic/diagram-core` — `sequence@1`, `state@1`, the next
// profile — fails this test until it has either a live docs page or an explicit
// pending entry with a reason. "Forgot to document it" and "not documented yet,
// and here is why" are two different things; only the second may pass.

import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { m3ProfileRegistry } from "@sentropic/diagram-core";
import { COMPONENTS, componentHref } from "../components-catalog";
import { buildComponentNavGroups, buildDiagramFamilyNav, resolveBreadcrumb } from "../docs-navigation";
import { governanceScenarios } from "./governanceFlows";

const HERE = dirname(fileURLToPath(import.meta.url));
/** `apps/docs/src` */
const SRC = resolve(HERE, "../..");
const ROUTES = join(SRC, "routes/components");

/**
 * A family with a live page. `slug` is the route under `/components/`; `scene`
 * is the module that builds the example the page mounts, when the family has
 * one, so the page cannot claim a scene it does not have.
 */
interface DocumentedFamily {
  readonly slug: string;
}

/** A family deliberately not documented yet, with the reason it is not. */
interface PendingFamily {
  readonly reason: string;
  /** The lot that will document it, when one is planned. */
  readonly lot?: string;
}

/**
 * Where each registered family is documented today. The order follows the
 * registry; a family missing here fails the test.
 */
const DOCUMENTED: Readonly<Record<string, DocumentedFamily>> = {
  // The host itself, documented on the overview page, and its two readings:
  // generic@2 on the architecture page; @1 shares the generic scene model.
  "generic@1": { slug: "diagram-scene-figure" },
  "generic@2": { slug: "diagram-architecture" },
  // sequence@1 has its own family page with a live scene.
  "sequence@1": { slug: "diagram-sequence" },
  // Lot B: one page per remaining rendered family.
  "archimate@2": { slug: "diagram-archimate" },
  "erd@1": { slug: "diagram-erd" },
  "dataflow@1": { slug: "diagram-dataflow" }
};

/**
 * Families that exist in the registry and are not documented yet. Each entry
 * names what is missing and who owes it, so the gap is visible in the repo
 * rather than implied by an absent page.
 */
const PENDING: Readonly<Record<string, PendingFamily>> = {
  "archimate@1": { reason: "superseded by archimate@2, which lot B documents", lot: "none (superseded)" },
  "bpmn@1": { reason: "BpmnCanvas on main still relies on bpmn-js/bpmn-moddle; a page would ship bpmn-js in the docs bundle (bpmn-js exit)", lot: "none yet" },
  "bpmn@2": { reason: "The DiagramView page draws process graphs in BPMN notation and describes BPMN XML input, but no page opens a BPMN file read as bpmn@2 yet.", lot: "none yet" },
  "bpmn@3": { reason: "The DiagramView page demonstrates BPMN notation but does not open an editable BPMN project.", lot: "none yet" },
  "lineage@1": { reason: "The ontology explorer ships a static export. A live DiagramSceneFigure example for bands and optional levels is still pending.", lot: "none yet" },
  "process@1": {
    reason:
      "Unpublished on the owner's request (21/12): the swimlane model was never validated and must not be presented as a reference or example. The /components/diagram-process route is deleted outright (404); the engine code and its guard tests are untouched, their purge is a separate later lot.",
    lot: "none (unpublished)"
  },
  "state@1": { reason: "lifecycle states, transitions and composite frames need their own scene", lot: "lot B" },
  "uml@1": { reason: "UML skeleton profile: no complete rendering to show yet", lot: "lot B" },
  "uml@2": { reason: "UML skeleton profile: no complete rendering to show yet", lot: "lot B" }
};

/** The route file a documented family must have. */
function pagePath(slug: string): string {
  return join(ROUTES, slug, "+page.svelte");
}

const registered = m3ProfileRegistry.list();

describe("diagram family documentation coverage", () => {
  it("registers the families this test knows about", () => {
    // A guard on the guard: if the registry grows, this fails loudly and the
    // two tables above must be extended deliberately.
    expect(registered).toEqual([
      "archimate@1",
      "archimate@2",
      "bpmn@1",
      "bpmn@2",
      "bpmn@3",
      "dataflow@1",
      "erd@1",
      "generic@1",
      "generic@2",
      "lineage@1",
      "process@1",
      "sequence@1",
      "state@1",
      "uml@1",
      "uml@2"
    ]);
  });

  it("gives every registered family a docs page or a declared pending reason", () => {
    const unaccounted = registered.filter(
      (family) => DOCUMENTED[family] === undefined && PENDING[family] === undefined
    );
    expect(unaccounted, `families with neither a page nor a reason: ${unaccounted.join(", ")}`).toEqual([]);
  });

  it("serves a real page for every documented family", () => {
    for (const [family, entry] of Object.entries(DOCUMENTED)) {
      const path = pagePath(entry.slug);
      expect(existsSync(path), `${family} points at ${path}, which does not exist`).toBe(true);
    }
  });

  it("does not declare a family both documented and pending", () => {
    const both = registered.filter((family) => DOCUMENTED[family] !== undefined && PENDING[family] !== undefined);
    // A family is either documented or pending, never both: an overlap is a
    // stale table entry hiding a real gap.
    expect(both).toEqual([]);
  });

  it("states a reason for every pending family", () => {
    for (const [family, entry] of Object.entries(PENDING)) {
      expect(entry.reason.trim().length, `${family} has an empty reason`).toBeGreaterThan(10);
    }
  });

  it("renders the live figure, not a screenshot, on each documented page", () => {
    for (const [family, entry] of Object.entries(DOCUMENTED)) {
      const source = readFileSync(pagePath(entry.slug), "utf8");
      expect(source, `${family}: /components/${entry.slug} must mount DiagramSceneFigure`).toContain(
        "<DiagramSceneFigure"
      );
      // A static capture would be a <img> or a data URI of a drawing.
      expect(source, `${family}: no static diagram image on /components/${entry.slug}`).not.toMatch(
        /<img[^>]+(?:scene|diagram)[^>]*>/i
      );
      // Every documented page carries the live Interactions section.
      expect(source, `${family}: /components/${entry.slug} must have an Interactions section`).toMatch(
        /id="interactions"/
      );
    }
  });

  it("ships no bpmn-js dependency for the pending BPMN family", () => {
    // The BPMN page stays pending until BpmnCanvas drops bpmn-js: a docs page
    // that mounted it would pull bpmn-js and bpmn-moddle into the site bundle.
    const manifest = JSON.parse(readFileSync(resolve(SRC, "../package.json"), "utf8")) as {
      dependencies?: Record<string, string>;
      devDependencies?: Record<string, string>;
    };
    const names = [...Object.keys(manifest.dependencies ?? {}), ...Object.keys(manifest.devDependencies ?? {})];
    expect(names.filter((name) => /bpmn/i.test(name))).toEqual([]);
  });

  it("makes every diagram family route reachable from the overview page", () => {
    // Navigation and the /components index both derive from COMPONENTS
    // (docs-navigation.ts buildComponentNavGroups), so a catalog row is the
    // ordinary way a page is reached. A diagram FAMILY page is not a component
    // though: a catalog row would make the component-index generator refuse the
    // build ("exported nowhere"), because no Svelte barrel exports a docs page.
    //
    // So reachability, not catalogue membership, is the rule this test holds:
    // every `diagram-*` route that mounts the figure must be linked from the
    // overview page's « Familles » section (`buildDiagramFamilyNav` feeds it).
    //
    // `diagram-scheduling` is the one declared exception: it is the M1.4b
    // ArchiMate projection page, authored by another lot and deliberately
    // route-local. `diagram-scheduling.test.ts` holds its live figure.
    // `diagram-process` needed no exception: the process@1 model was never
    // validated and was unpublished on the owner's request (21/12), and its
    // route is deleted outright (404) — pinned absent by the test below.
    // Naming the exception here keeps the gap visible instead of letting the
    // check widen.
    const outOfScope = new Set(["diagram-scheduling"]);
    const routes = readdirSync(ROUTES, { withFileTypes: true })
      .filter((entry) => entry.isDirectory() && entry.name.startsWith("diagram-"))
      .map((entry) => entry.name)
      .filter((slug) => !outOfScope.has(slug))
      .sort();
    const linked = buildDiagramFamilyNav("fr").map((item) => item.href);
    // DiagramView is a catalogued component, not a family, so the overview
    // links it directly beside the family list.
    const overview = readFileSync(pagePath("diagram-scene-figure"), "utf8");
    const orphans = routes.filter(
      (slug) => slug !== "diagram-scene-figure" && !linked.includes(`/components/${slug}`)
        && !overview.includes(`<a href="/components/${slug}">`)
    );
    expect(orphans, `diagram routes unreachable from the overview: ${orphans.join(", ")}`).toEqual([]);
    // A family page linked from nowhere else still has to be a real page.
    for (const href of linked) {
      expect(existsSync(pagePath(href.replace("/components/", ""))), `${href} has no page`).toBe(true);
    }
    // The overview itself is the page that carries the links, and the section
    // is what makes them findable: a link list without its heading would pass
    // a link check while being unannounced.
    expect(overview).toMatch(/id="familles"/);
    expect(overview).toContain("{#each families as family (family.href)}");
    expect(overview).toContain("buildDiagramFamilyNav");
    // Family pages stay out of the catalog: that is the generator's rule, and
    // re-adding one would break the component index, not this test.
    const hrefs = COMPONENTS.map(componentHref);
    for (const href of linked) {
      expect(hrefs, `${href} is catalogued, and a docs page cannot be`).not.toContain(href);
    }
    // The catalogued diagram entries stay catalogued, under their own page: a
    // `groupSlug` would point the navigation and the index at another route.
    const nodeSlugs = routes.filter((slug) => linked.includes(`/components/${slug}`) === false);
    for (const slug of nodeSlugs) {
      const entry = COMPONENTS.find((component) => componentHref(component) === `/components/${slug}`);
      expect(entry?.status, `${slug} is catalogued as a stub`).toBe("documented");
    }
    const nav = buildComponentNavGroups().flatMap((group) => group.items);
    const item = nav.find((entry) => entry.href === "/components/diagram-scene-figure");
    expect(item, "diagram-scene-figure is absent from the docs navigation").toBeDefined();
    // The family pages carry their own name in the breadcrumb even though no
    // catalog row names them.
    expect(resolveBreadcrumb("/components/diagram-architecture").map((step) => step.label)).toEqual([
      "Catalogue",
      "Composants",
      "Diagramme d'architecture"
    ]);
  });

  it("demonstrates numbered flow steps on the diagram pages", () => {
    // The brief requires the scenario/flow-step navigation in each page's
    // Interactions section: a page that declares scenarios in its scene only
    // would pass a caption check, so the wiring is read from the source. The
    // architecture and ArchiMate pages control both the filter and the step;
    // the overview page controls them too, on its own scene.
    //
    // The other families paint their numbers themselves, from the layout, and
    // their profiles declare neither `flow-step` nor `flow-scenario`: a page
    // that passed the flow props would claim a navigation the document cannot
    // carry. They document the painted numbering instead.
    for (const slug of ["diagram-architecture", "diagram-scene-figure", "diagram-archimate"]) {
      const source = readFileSync(pagePath(slug), "utf8");
      for (const prop of ["{scenario}", "{activeStep}", "{onStepChange}", "{onScenarioChange}"]) {
        expect(source, `${slug} must pass ${prop} to the figure`).toContain(prop);
      }
      expect(source, `${slug} must demonstrate the flow in its Interactions section`).toMatch(
        /Parcourir un scénario numéroté/
      );
      expect(source, `${slug} must show the step the figure reported`).toContain("data-scene-step");
    }
    for (const slug of ["diagram-dataflow", "diagram-erd"]) {
      const source = readFileSync(pagePath(slug), "utf8");
      expect(source, `${slug} must not pass a scenario filter its profile cannot carry`).not.toContain(
        "{onScenarioChange}"
      );
      expect(source, `${slug} must say how its numbers are produced`).toMatch(/Lire les étapes numérotées|numérot/);
    }
  });

  it("pins the absence of the unpublished process@1 route, nav entry and scene", () => {
    // The owner ordered the never-validated process@1 swimlane model eradicated
    // from every reference (« éradiqué de toute référence »). The route is
    // deleted outright, not kept as a tombstone: it must 404, be linked from
    // no navigation list, appear in no COMPONENTS href, and no apps/docs source
    // may import the process scene.
    expect(existsSync(pagePath("diagram-process")), "/components/diagram-process must not exist (404)").toBe(false);
    expect(existsSync(join(ROUTES, "diagram-process")), "the diagram-process route directory must be gone").toBe(false);
    for (const locale of ["fr", "en"] as const) {
      expect(buildDiagramFamilyNav(locale).map((item) => item.href)).not.toContain("/components/diagram-process");
    }
    expect(buildComponentNavGroups().flatMap((group) => group.items).map((item) => item.href)).not.toContain(
      "/components/diagram-process"
    );
    expect(COMPONENTS.map(componentHref)).not.toContain("/components/diagram-process");
    // No apps/docs source may import or reference the process scene, so the
    // model cannot come back through another renderer or a static capture.
    const offenders: string[] = [];
    const walk = (dir: string): void => {
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        const path = join(dir, entry.name);
        if (entry.isDirectory()) {
          if (entry.name !== "node_modules") walk(path);
        } else if (/\.(ts|svelte|js|mjs)$/.test(entry.name)) {
          const source = readFileSync(path, "utf8");
          if (/processScene|diagram-scenes\/processScene|process-parcours/.test(source) && !path.endsWith("diagram-coverage.test.ts")) {
            offenders.push(path);
          }
        }
      }
    };
    walk(SRC);
    expect(offenders, `apps/docs sources still referencing the process scene: ${offenders.join(", ")}`).toEqual([]);
  });

  it("keeps every numbered step on cards the scene already draws", () => {
    // A `flow-step` the layout cannot route is dropped by the engine and the
    // scenario shrinks silently: the page would then number fewer steps than it
    // announces. The scenes therefore run each step between two leaf cards of
    // one container — the engine's internal target — and never add a link the
    // source document lacks.
    const source = JSON.parse(readFileSync(join(HERE, "governance-scene.json"), "utf8")) as {
      entities: Record<string, { type: string }>;
      relations: Record<string, { type: string; endpoints: { role: string; target: string }[] }>;
    };
    const containerOf = Object.fromEntries(
      Object.values(source.relations)
        .filter((relation) => relation.type === "contains")
        .map((relation) => [
          relation.endpoints.find((endpoint) => endpoint.role === "child")?.target ?? "",
          relation.endpoints.find((endpoint) => endpoint.role === "parent")?.target ?? ""
        ])
    ) as Record<string, string>;
    const endpointsOf = Object.fromEntries(
      governanceScenarios.map((scenario) => [
        scenario.id,
        scenario.steps.flatMap((step) => [step.from, step.to])
      ])
    ) as Record<string, string[]>;
    for (const [scenario, endpoints] of Object.entries(endpointsOf)) {
      for (const entity of endpoints) {
        expect(source.entities[entity], `${scenario}: ${entity} is not a card of the source scene`).toBeDefined();
        expect(source.entities[entity]?.type, `${scenario}: ${entity} is a container, not a card`).not.toBe(
          "container"
        );
        expect(containerOf[entity], `${scenario}: ${entity} sits in no container`).toBeDefined();
      }
      const parents = new Set(endpoints.map((entity) => containerOf[entity]));
      expect([...parents]).toHaveLength(1);
    }
  });
});
