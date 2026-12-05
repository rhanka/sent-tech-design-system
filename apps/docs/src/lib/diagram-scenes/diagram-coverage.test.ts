// Every diagram family the design system registers needs a page on the site.
//
// The registry below is the shipped one (`m3ProfileRegistry`), so a family
// added to `@sentropic/diagram-core` — `sequence@1`, `state@1`, the next
// profile — fails this test until it has either a live docs page or an explicit
// pending entry with a reason. "Forgot to document it" and "not documented yet,
// and here is why" are two different things; only the second may pass.

import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { m3ProfileRegistry } from "@sentropic/diagram-core";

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
});
