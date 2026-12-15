import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { canonicalJson } from "@sentropic/focus/editing";
import { collectDossierProfilePainters, PROFILE_PAINTER_KEYS } from "../src/focus-diagrams/profile-painters.js";
import { assembleStandaloneDossier } from "../dist/focus-kit.js";
import report from "./fixtures/focus-artifact/report.json";
import decisionV1 from "./fixtures/focus-artifact/decision-v1.json";

const PACKAGE_DIR = join(import.meta.dirname, "..");
const KIT_DIR = join(PACKAGE_DIR, "dist", "focus-kit");
const KIT_MANIFEST_PATH = join(PACKAGE_DIR, "dist", "focus-kit-manifest.json");

function cspHash(text: string): string {
  return `'sha256-${createHash("sha256").update(text).digest("base64")}'`;
}

function dossierWithScene(profile: string) {
  return {
    ...decisionV1,
    sections: decisionV1.sections.map((section) =>
      section.kind === "diagram"
        ? {
            ...section,
            scene: {
              documentId: `document:test-${profile}`,
              schemaVersion: { major: 1, minor: 1 },
              revision: 0,
              profileRefs: [profile],
              typeDefinitions: {},
              ports: {},
              resources: {},
              extensions: [],
              entities: {},
              relations: {},
            },
          }
        : section,
    ),
  };
}

describe("Focus kit lazy profile painters", () => {
  it("maps every supported diagram profile to its lazy painter chunk key", () => {
    expect(collectDossierProfilePainters(report)).toEqual([]);
    expect(collectDossierProfilePainters(dossierWithScene("generic@1"))).toEqual([]);
    expect(collectDossierProfilePainters(dossierWithScene("generic@2"))).toEqual([]);
    expect(collectDossierProfilePainters(dossierWithScene("archimate@2"))).toEqual(["archimate"]);
    expect(collectDossierProfilePainters(dossierWithScene("erd@1"))).toEqual(["erd"]);
    expect(collectDossierProfilePainters(dossierWithScene("process@1"))).toEqual(["process"]);
    expect(collectDossierProfilePainters(dossierWithScene("dataflow@1"))).toEqual(["process"]);
    expect(collectDossierProfilePainters(dossierWithScene("sequence@1"))).toEqual(["sequence"]);
    expect(collectDossierProfilePainters(dossierWithScene("state@1"))).toEqual(["state"]);
  });

  it("collects painters from views companion and mixed-profile entities/relations", () => {
    const mixed = {
      ...decisionV1,
      sections: decisionV1.sections.map((section) =>
        section.kind === "diagram"
          ? {
              ...section,
              scene: {
                profileRefs: ["generic@2"],
                entities: {
                  "entity:a": { profile: "archimate@2" },
                },
                relations: {},
              },
            }
          : section,
      ),
    };
    const views = {
      diagrams: {
        other: {
          scene: {
            profileRefs: ["erd@1"],
            entities: {},
            relations: {},
          },
        },
      },
    };
    expect(collectDossierProfilePainters(mixed, views)).toEqual(["archimate", "erd"]);
  });

  it("ships all five profile painter chunks in the Focus kit manifest with zero static imports", () => {
    const manifest = JSON.parse(readFileSync(KIT_MANIFEST_PATH, "utf8")) as {
      files: { path: string; mimeType: string; size: number; sha256: string }[];
    };
    const paths = manifest.files.map((file) => file.path);
    expect(paths).toContain("index.html");
    expect(paths).toContain("renderer/dossier.css");
    expect(paths).toContain("renderer/dossier.js");
    for (const key of PROFILE_PAINTER_KEYS) {
      const rel = `renderer/painters/${key}.js`;
      expect(paths).toContain(rel);
      const source = readFileSync(join(KIT_DIR, rel), "utf8");
      expect(source).not.toMatch(/^\s*import\s+/m);
      expect(source).not.toMatch(/\beval\s*\(|\bnew\s+Function\b/);
      expect(source).toContain(`__stFocusPainterFactories`);
    }
  });

  it("embeds zero painter chunks for text-only and generic standalone offline dossiers", () => {
    const baseJs = readFileSync(join(KIT_DIR, "renderer", "dossier.js"), "utf8").replace(/<\/script/gi, "<\\/script");
    for (const doc of [report, dossierWithScene("generic@1"), dossierWithScene("generic@2")]) {
      const html = assembleStandaloneDossier({ document: canonicalJson(doc) });
      const moduleScripts = [...html.matchAll(/<script type="module">([\s\S]*?)<\/script>/g)];
      expect(moduleScripts).toHaveLength(1);
      expect(html).toContain(`script-src ${cspHash(baseJs)}`);
    }
  });

  it.each([
    ["archimate@2", "archimate"],
    ["erd@1", "erd"],
    ["process@1", "process"],
    ["dataflow@1", "process"],
    ["sequence@1", "sequence"],
    ["state@1", "state"],
  ] as const)("embeds only the %s painter chunk in standalone offline HTML with matching CSP hashes", (profile, key) => {
    const baseJs = readFileSync(join(KIT_DIR, "renderer", "dossier.js"), "utf8").replace(/<\/script/gi, "<\\/script");
    const painterJs = readFileSync(join(KIT_DIR, "renderer", "painters", `${key}.js`), "utf8").replace(/<\/script/gi, "<\\/script");
    const html = assembleStandaloneDossier({ document: canonicalJson(dossierWithScene(profile)) });
    const moduleScripts = [...html.matchAll(/<script type="module">([\s\S]*?)<\/script>/g)];
    expect(moduleScripts).toHaveLength(2);
    expect(moduleScripts[0]![1]).toBe(painterJs);
    expect(moduleScripts[1]![1]).toBe(baseJs);
    expect(html).toContain(`script-src ${cspHash(painterJs)} ${cspHash(baseJs)}`);
    expect(html).not.toContain("blob:");
    expect(html).not.toContain("'unsafe-eval'");
  });

  it("still assembles invalid JSON standalone dossiers with zero painter chunks", () => {
    const html = assembleStandaloneDossier({ document: "{invalid json" });
    const moduleScripts = [...html.matchAll(/<script type="module">([\s\S]*?)<\/script>/g)];
    expect(moduleScripts).toHaveLength(1);
  });
});
