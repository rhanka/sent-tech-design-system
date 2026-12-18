import { canonicalJson, baseDigest } from "@sentropic/focus/editing";
import { buildDossierViews } from "@sentropic/design-system-elements/dossier-views";
import { assembleStandaloneDossier } from "@sentropic/design-system-elements/focus-kit";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { views } from "./loan.mjs";

/** Replay the same scenes through the installed kit, including noscript. */
export async function offline(dir, descriptions) {
  const kit = JSON.parse(await readFile(new URL("../../dist/focus-kit-manifest.json", import.meta.url), "utf8"));
  const ref = "report-equipment-loan";
  const cursor = "2026-12-17T00:00:00Z";
  const sections = [...views].sort((a,b) => a.number - b.number).flatMap(({ number, id, title, alt, scene }) => {
    const [reference, summary] = descriptions[number];
    // Focus requires an inline source alongside the authoritative scene.
    const source = "flowchart LR\nview[\"" + title + "\"]";
    return [
      { id: "intro-" + number, kind: "prose", targetRef: ref, markdown: "## " + number + " · " + reference + "\n\n" + summary },
      { id, kind: "diagram", targetRef: ref, alt, scene, syntax: "mermaid", source },
    ];
  });
  const doc = {
    ref, subject: "Prêt d’outils", title: "Le prêt d’outils", hash: baseDigest(sections), cursor, sections,
    schemaVersion: 2, kind: "report", sources: [], citations: [], evidenceGroups: [], annexes: [],
    amendmentTrace: [], interactions: [], provenance: { source: "Modèle fictif", readAt: cursor },
    readability: { ownerRequestQuote: "Isomorphic, with synthetic tool-lending data, labels on/off demo kept.",
      stakes: "Suivre la demande du membre et la réponse du comptoir.", stakesLevel: "medium", readingBudgetMinutes: 5 },
  };
  const companion = buildDossierViews(doc, kit);
  const derived = canonicalJson(companion);
  const manifest = {
    contract: "focus-dossier/1", document: { digest: baseDigest(doc) }, renderer: { digest: baseDigest(kit) },
    derived: [{ path: "views.json", mimeType: "application/json", digest: baseDigest(companion), bytes: Buffer.byteLength(derived) }],
  };
  const input = { document: canonicalJson(doc), views: derived, manifest: canonicalJson(manifest) };
  const html = assembleStandaloneDossier(input);
  if ((html.match(/<figure><img src="data:image\/svg/g) ?? []).length !== views.length) throw Error("Offline diagram replay failed");
  await writeFile(join(dir, "dossier.json"), input.document);
  await writeFile(join(dir, "views.json"), derived);
  await writeFile(join(dir, "focus.manifest.json"), input.manifest);
  await writeFile(join(dir, "focus.html"), html);
}
