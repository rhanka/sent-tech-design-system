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
import { buildComponentNavGroups } from "../docs-navigation";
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
  "generic@2": { slug: "diagram-architecture" }
};

/**
 * Families that exist in the registry and are not documented yet. Each entry
 * names what is missing and who owes it, so the gap is visible in the repo
 * rather than implied by an absent page.
 */
const PENDING: Readonly<Record<string, PendingFamily>> = {
  "archimate@1": { reason: "superseded by archimate@2", lot: "none (superseded)" },
  "archimate@2": { reason: "component cards, layers and ArchiMate notation not documented yet", lot: "lot B" },
  "erd@1": { reason: "tables, PK/FK/UK chips and crow's foot need their own anonymised scene", lot: "lot B" },
  "process@1": { reason: "workflow boxes, swimlanes and step table need their own scene", lot: "lot B" },
  "dataflow@1": { reason: "numbered flows are specified in docs/DC2C_NUMBERED_FLOWS.md but have no page yet", lot: "lot B" },
  "bpmn@1": { reason: "BpmnCanvas on main still relies on bpmn-js/bpmn-moddle; a page would ship bpmn-js in the docs bundle (bpmn-js exit)", lot: "lot B" },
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
      "dataflow@1",
      "erd@1",
      "generic@1",
      "generic@2",
      "process@1",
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

  it("lists every diagram docs route in the components catalog", () => {
    // Navigation and the /components index both derive from COMPONENTS
    // (docs-navigation.ts buildComponentNavGroups), so a page absent from the
    // catalog is a page nobody can reach. Every route this feature adds is a
    // `diagram-*` page, so that is the family checked exhaustively.
    //
    // `diagram-scheduling` is the one declared exception: it is the M1.4b
    // ArchiMate projection page, authored by another lot, deliberately
    // route-local, and it renders `DiagramCard` rather than a scene figure.
    // Naming it here keeps the gap visible instead of letting the check widen.
    const outOfScope = new Set(["diagram-scheduling"]);
    const routes = readdirSync(ROUTES, { withFileTypes: true })
      .filter((entry) => entry.isDirectory() && entry.name.startsWith("diagram-"))
      .map((entry) => entry.name)
      .filter((slug) => !outOfScope.has(slug))
      .sort();
    const hrefs = COMPONENTS.map(componentHref);
    const orphans = routes.filter((slug) => !hrefs.includes(`/components/${slug}`));
    expect(orphans, `diagram routes missing from COMPONENTS: ${orphans.join(", ")}`).toEqual([]);
    // The catalog entry must be the page, not a stub pointing elsewhere, and it
    // must be the page itself: a `groupSlug` would link the navigation and the
    // index card to another route.
    for (const slug of routes) {
      const entry = COMPONENTS.find((component) => componentHref(component) === `/components/${slug}`);
      expect(entry?.status, `${slug} is catalogued as a stub`).toBe("documented");
      expect(entry?.groupSlug, `${slug} is catalogued under another page`).toBeUndefined();
    }
    // docs-navigation.ts derives the sidebar from COMPONENTS: the pages this
    // feature adds must appear there, under their own slug and their own name.
    const nav = buildComponentNavGroups().flatMap((group) => group.items);
    for (const slug of ["diagram-scene-figure", "diagram-architecture"]) {
      const item = nav.find((entry) => entry.href === `/components/${slug}`);
      expect(item, `${slug} is absent from the docs navigation`).toBeDefined();
    }
    expect(nav.find((entry) => entry.href === "/components/diagram-architecture")?.label).toBe("DiagramArchitecture");
  });

  it("demonstrates numbered flow steps on the diagram pages", () => {
    // The brief requires the scenario/flow-step navigation in each page's
    // Interactions section: a page that declares scenarios in its scene only
    // would pass a caption check, so the wiring is read from the source. The
    // architecture page controls both the filter and the step; the overview
    // page controls them too, on its own scene.
    for (const slug of ["diagram-architecture", "diagram-scene-figure"]) {
      const source = readFileSync(pagePath(slug), "utf8");
      for (const prop of ["{scenario}", "{activeStep}", "{onStepChange}", "{onScenarioChange}"]) {
        expect(source, `${slug} must pass ${prop} to the figure`).toContain(prop);
      }
      expect(source, `${slug} must demonstrate the flow in its Interactions section`).toMatch(
        /Parcourir un scénario numéroté/
      );
      expect(source, `${slug} must show the step the figure reported`).toContain("data-scene-step");
    }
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
