import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import "@angular/compiler";

import * as angular from "../dist/index.js";

const svelteIndex = readFileSync(resolve("../components-svelte/src/lib/index.ts"), "utf8");
// Svelte-only catalogue rows are declared by the component-index parity
// (parity-baseline gaps, e.g. diagram-card/diagram-zone in lot DC-1): the
// generated index records their angular cell as missing/no-counterpart, so
// they are excluded from the expected Angular surface via that recorded
// parity, not via a name list in this test.
const componentIndex = JSON.parse(
  readFileSync(resolve("../component-index/generated/component-index.json"), "utf8"),
);
const absentFromAngular = new Set(
  componentIndex.entries
    .filter(
      (entry: { parity?: Record<string, string> }) =>
        entry.parity?.angular === "missing" || entry.parity?.angular === "no-counterpart",
    )
    .map(
      (entry: { path: string }) =>
        JSON.parse(readFileSync(resolve("../component-index/generated", entry.path), "utf8")).displayName,
    ),
);
// Anchored to line start (with `m`) so a commented-out export line is not read
// as a real one — an unanchored pattern matched inside `// export { default as
// Foo }` and demanded an Angular component for a Svelte export that does not
// exist.
const REVIEW_KIT_SVELTE_ONLY = new Set([
  "CommentAuthorship",
  "CommentComposer",
  "CommentLayer",
  "CommentPin",
  "CommentThread",
  "OrphanList",
  "ReviewCapture",
  "ReviewModeToggle",
  "ReviewPanel",
  "ThreadPanel",
]);

// Survey kit (lots S-1..S-4) — Svelte-only until catalog/multi-framework lots.
const SURVEY_KIT_SVELTE_ONLY = new Set([
  "LikertScale",
  "SurveyForm",
  "SurveyNav",
  "SurveyPrivacyNotice",
  "SurveyQuestionCard",
  "SurveyResults",
]);

// Explorer lot 1 ships only the Svelte reference adapter.
const ONTOLOGY_SVELTE_ONLY = new Set([
  "OntologyExplorerShell",
  "ExplorerTree",
  "EntityInspector",
  "EntityCard",
  "HoverCard",
]);

const componentNames = [
  ...svelteIndex.matchAll(/^export \{ default as (\w+)(?:,| \})/gm),
]
  .map((match) => match[1])
  // AppShell + IdentityButton = chrome applicatif svelte-only (ex-paquet app-shell,
  // replié dans design-system-svelte) ; review-kit (DS-3..DS-5) et survey-kit (S-1..S-4)
  // sont svelte-only à ce lot (aucun port Angular dans le périmètre).
  .filter(
    (name) =>
      name !== "AppShell" &&
      name !== "IdentityButton" &&
      !REVIEW_KIT_SVELTE_ONLY.has(name) &&
      !SURVEY_KIT_SVELTE_ONLY.has(name) &&
      !ONTOLOGY_SVELTE_ONLY.has(name),
  )
  .filter((name) => !absentFromAngular.has(name));

describe("Angular public surface", () => {
  it.each(componentNames)("exports standalone %s component", (name) => {
    const value = angular[name];
    expect(typeof value).toBe("function");
    expect((value as { stComponentName?: string }).stComponentName).toBe(name);
  });

  it("tracks Svelte-only survey and explorer exports in component-index barrelOnly parity baseline", () => {
    const parityBaseline = JSON.parse(
      readFileSync(resolve("../component-index/parity-baseline.json"), "utf8"),
    );
    const barrelOnlySvelte = new Set<string>(parityBaseline.barrelOnly?.svelte ?? []);
    for (const name of [...SURVEY_KIT_SVELTE_ONLY, ...ONTOLOGY_SVELTE_ONLY]) {
      expect(svelteIndex).toMatch(new RegExp(`^export \\{ default as ${name}(?:,| \\})`, "m"));
      expect(barrelOnlySvelte.has(name)).toBe(true);
      expect(parityBaseline.barrelOnly.angular).not.toContain(name);
    }
  });

  it("exports Svelte-canonical runtime helpers", () => {
    expect(angular.identityInitial({ displayName: "Ada Lovelace" })).toBe("A");
    expect(angular.deriveInitials("Ada Lovelace")).toBe("AL");
    expect(angular.edgeDashArray("dotted")).toBe("1 4");
    expect(angular.nodeShapePath("diamond", 4)).toContain("L");
  });
});
