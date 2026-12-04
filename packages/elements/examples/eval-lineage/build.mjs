import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { baseDigest, canonicalJson } from "@sentropic/focus/editing";
import { assertFocusDocument } from "@sentropic/focus/validate";
import { assembleStandaloneDossier } from "@sentropic/design-system-elements/focus-kit";
import { buildDossierViews } from "@sentropic/design-system-elements/dossier-views";
import { decisionDocument, reportDocument, tableReportDocument } from "./fixture.mjs";

export function buildPreview(doc) {
  assertFocusDocument(doc);
  const kit = JSON.parse(readFileSync(new URL(import.meta.resolve("@sentropic/design-system-elements/focus-kit/manifest.json"))));
  const views = buildDossierViews(doc, kit);
  if (views === undefined) return assembleStandaloneDossier({ document: canonicalJson(doc) });
  const viewBytes = canonicalJson(views);
  const manifest = {
    contract: "focus-dossier/1",
    document: { digest: views.documentDigest },
    renderer: { digest: views.rendererDigest },
    derived: [{ path: "views.json", mimeType: "application/json", bytes: Buffer.byteLength(viewBytes), digest: baseDigest(views) }],
  };
  return assembleStandaloneDossier({ document: canonicalJson(doc), views: viewBytes, manifest: canonicalJson(manifest) });
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const output = resolve(process.argv[2] ?? "tmp/eval-lineage");
  mkdirSync(output, { recursive: true });
  for (const [name, doc] of [["decision", decisionDocument], ["report", reportDocument], ["report-tables", tableReportDocument]]) {
    writeFileSync(resolve(output, `${name}.json`), canonicalJson(doc));
    writeFileSync(resolve(output, `${name}.html`), buildPreview(doc));
  }
  console.log(output);
}
