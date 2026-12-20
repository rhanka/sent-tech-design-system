import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  ARCHIMATE2_PROFILE_ID,
  createDocument,
  documentRef,
  entityRef,
  enumeration,
  text,
  type Entity,
  type Relation,
} from "@sentropic/diagram-core";
import { describe, expect, it } from "vitest";

const packageDir = join(dirname(fileURLToPath(import.meta.url)), "..");

interface PackageManifest {
  readonly exports: Readonly<Record<string, { readonly types?: string; readonly import?: string }>>;
}

function readManifest(): PackageManifest {
  return JSON.parse(readFileSync(join(packageDir, "package.json"), "utf8")) as PackageManifest;
}

describe("the ./archimate-sparx public subpath export", () => {
  it("keeps ./archimate-sparx in package.json exports next to ./archimate-sheet", () => {
    const manifest = readManifest();
    expect(manifest.exports["./archimate-sparx"]).toEqual({
      types: "./dist/archimate-sparx.d.ts",
      import: "./dist/archimate-sparx.js",
    });
    expect(manifest.exports["./archimate-sheet"]).toEqual({
      types: "./dist/archimate-sheet.d.ts",
      import: "./dist/archimate-sheet.js",
    });
  });

  it("loads the built ./archimate-sparx entry and calls each painter once", async () => {
    const { defaultCardMeasure } = await import("../dist/presentation/diagramCardModel.js") as {
      defaultCardMeasure: (text: string, role: string, availableWidth: number) => unknown;
    };
    const sparx = await import("../dist/archimate-sparx.js") as {
      renderArchimateSparxCard: (input: unknown) => string;
      renderArchimateEdgeSvg: (edge: unknown) => string;
      archimateTextOverflow: (input: unknown) => readonly unknown[];
      archimateRelationOf: (relation: Relation | undefined) => { readonly type: string } | undefined;
      ARCHIMATE_SPARX_GEOMETRY: Readonly<Record<string, unknown>>;
    };

    for (const name of ["renderArchimateSparxCard", "renderArchimateEdgeSvg", "archimateTextOverflow", "archimateRelationOf"] as const) {
      expect(typeof sparx[name], name).toBe("function");
    }
    expect(typeof sparx.ARCHIMATE_SPARX_GEOMETRY).toBe("object");

    // One archimate@2 document with a single business-actor card and one
    // assignment relation, so every required export answers on real input.
    const profile = ARCHIMATE2_PROFILE_ID;
    const entity: Entity = {
      id: entityRef("business-actor"), profile, type: "business-actor",
      attributes: { name: text("Example clerk"), layer: enumeration("business") },
    };
    const document = {
      ...createDocument({ documentId: documentRef("archimate-sparx-export-smoke"), profileRefs: [profile] }),
      entities: { [entity.id]: entity },
    };
    const relation: Relation = {
      id: "relation:assignment" as Relation["id"], profile, type: "assignment", endpoints: [], attributes: {},
    };
    const input = {
      document, entity: entity.id, text: { title: "Example clerk", kicker: "Business actor" },
      width: 260, height: 146.25, measure: defaultCardMeasure,
    };

    const card = sparx.renderArchimateSparxCard(input);
    expect(card).toContain("st-diagramArchimateCard");

    const overflow = sparx.archimateTextOverflow(input);
    expect(Array.isArray(overflow)).toBe(true);

    const spec = sparx.archimateRelationOf(relation);
    expect(spec?.type).toBe("assignment");

    const edge = sparx.renderArchimateEdgeSvg({
      occurrence: "occurrence:r.assignment",
      points: [{ x: 0, y: 0 }, { x: 0, y: 100 }, { x: 200, y: 100 }],
      spec,
    });
    expect(edge).toContain('data-archimate-relation="assignment"');
  });
});
