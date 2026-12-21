import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import type { ProfilePainterKey } from "@sentropic/diagram-canvas/profile-painters";
import { assertFocusDocument } from "@sentropic/focus/validate";
import { diagramFallbackUrl } from "./focus-diagrams/diagram-svg.js";
import { DossierDiagramError } from "./focus-diagrams/diagram-source.js";
import { prepareDossierDiagramFromViews, validateDossierViews } from "./focus-diagrams/dossier-views.js";
import { collectDossierProfilePainters } from "./focus-diagrams/profile-painters.js";

export interface StandaloneDossier {
  /** Canonical UTF-8 JSON as supplied by the publisher. */
  readonly document: string;
  /**
   * The `focus-dossier/1` manifest companion. Required together with `views`
   * when a diagram section carries no inline `scene` (a source-only Mermaid or
   * ecosystem diagram): the renderer resolves such a scene only from the views
   * companion, and assembly fails fast without it.
   */
  readonly manifest?: string;
  /**
   * The `focus-views/1` views companion built by `buildDossierViews`. Required
   * together with `manifest` when a diagram section carries no inline `scene`.
   */
  readonly views?: string;
}

const KIT_ROOT = join(dirname(fileURLToPath(import.meta.url)), "focus-kit");

function readKit(path: string): string {
  try {
    return readFileSync(join(KIT_ROOT, path), "utf8").replace(/\r\n?/g, "\n");
  } catch (error) {
    throw new Error(`Focus kit standalone assembly is missing required asset "${path}"`, { cause: error });
  }
}

function cspHash(text: string): string {
  return `'sha256-${createHash("sha256").update(text).digest("base64")}'`;
}

function noscriptDiagrams({ document, manifest, views }: StandaloneDossier): string {
  try {
    const input: unknown = JSON.parse(document);
    const sections = assertFocusDocument(input).sections.filter((section) => section.kind === "diagram");
    if (sections.length === 0) return "";
    const companions = validateDossierViews(input, manifest === undefined ? undefined : JSON.parse(manifest),
      views === undefined ? undefined : JSON.parse(views), new Set(sections.map(({ id }) => id)));
    const images = sections.map((section) => {
      const { expanded, title } = prepareDossierDiagramFromViews(section, companions.get(section.id));
      const alt = title.replaceAll("&", "&amp;").replaceAll('"', "&quot;").replaceAll("<", "&lt;");
      return `<figure><img src="${diagramFallbackUrl(expanded.svg)}" alt="${alt}"></figure>`;
    });
    return `<noscript><div class="st-dossier__diagramNoScript" data-st-theme="sent-tech">${images.join("")}</div></noscript>`;
  } catch {
    // Keep assembling invalid documents so the browser can report its usual error.
    return "";
  }
}

function collectStandalonePainterKeys({ document, views }: StandaloneDossier): readonly ProfilePainterKey[] {
  try {
    const parsedDoc: unknown = JSON.parse(document);
    const parsedViews: unknown = views === undefined ? undefined : JSON.parse(views);
    return collectDossierProfilePainters(parsedDoc, parsedViews);
  } catch {
    // Keep assembling invalid JSON documents so the browser can report its usual error.
    return [];
  }
}

function standalonePainters(input: StandaloneDossier): readonly string[] {
  return collectStandalonePainterKeys(input).map((key) =>
    readKit(`renderer/painters/${key}.js`).replace(/<\/script/gi, "<\\/script"),
  );
}

/**
 * Fail fast at assembly time when a diagram section carries neither an inline
 * scene nor a views companion: the standalone renderer resolves such a scene
 * only from the companion, so the boot would otherwise throw a
 * DossierDiagramError that the page used to swallow silently.
 *
 * Genuinely invalid JSON or Focus documents keep the existing behaviour — the
 * file is still assembled so the browser reports its usual error. An invalid
 * companion payload (digest mismatch, wrong contract) also keeps that
 * behaviour: the browser reports the specific companion error.
 */
export function assertStandaloneDiagramCompanions(input: StandaloneDossier): void {
  let parsed: unknown;
  try {
    parsed = JSON.parse(input.document);
  } catch {
    return;
  }
  let dossier;
  try {
    dossier = assertFocusDocument(parsed);
  } catch {
    return;
  }
  const sections = dossier.sections.filter((section) => section.kind === "diagram");
  const sourceOnly = sections.filter((section) => section.scene === undefined);
  if (sourceOnly.length === 0) return;
  let companionIds: ReadonlySet<string>;
  try {
    const companions = validateDossierViews(
      parsed,
      input.manifest === undefined ? undefined : JSON.parse(input.manifest),
      input.views === undefined ? undefined : JSON.parse(input.views),
      new Set(sections.map(({ id }) => id)),
    );
    companionIds = new Set(companions.keys());
  } catch {
    // Invalid companion payload: the browser reports the specific companion
    // error through its usual path; do not mask it with the generic one.
    return;
  }
  for (const section of sourceOnly) {
    if (!companionIds.has(section.id)) {
      throw new DossierDiagramError(section.id, "diagram-views-invalid", "A scene or a views companion is required");
    }
  }
}

/** Inline the packaged renderer and canonical input bytes for a file:// reader. */
export function assembleStandaloneDossier(input: StandaloneDossier): string {
  const { document, manifest, views } = input;
  assertStandaloneDiagramCompanions(input);
  const module = readKit("renderer/dossier.js").replace(/<\/script/gi, "<\\/script");
  const painters = standalonePainters(input);
  const css = readKit("renderer/dossier.css");
  const scriptHashes = [...painters, module].map(cspHash).join(" ");
  const csp = [
    "default-src 'none'",
    `script-src ${scriptHashes}`,
    `style-src ${cspHash(css)}`,
    // The published figure embeds one constant style attribute, on the process
    // card SVG. Keep that value compatible with strict CSP: ERD entity cards
    // carry their tokens as presentation attributes, never as a style.
    `style-src-attr 'unsafe-hashes' ${cspHash("font-family:var(--st-font-sans, Inter, system-ui, sans-serif)")}`,
    "img-src data:",
    "worker-src 'none'",
    "base-uri 'none'",
    "form-action 'none'",
  ].join("; ");
  const islands = [["document", document], ["manifest", manifest], ["views", views]]
    .flatMap(([name, value]) => value === undefined ? [] : [
      `<script type="application/octet-stream" data-st-dossier-${name}>${Buffer.from(value).toString("base64")}</script>`,
    ]);
  const scripts = [...painters, module].map((code) => `<script type="module">${code}</script>`);

  return readKit("index.html")
    .replace("</main>", () => `</main>${noscriptDiagrams(input)}`)
    .replace('<link rel="stylesheet" href="./renderer/dossier.css">', () =>
      `<meta http-equiv="Content-Security-Policy" content="${csp}">\n    <style>${css}</style>`)
    .replace('<script type="module" src="./renderer/dossier.js"></script>', () =>
      [...islands, ...scripts].join("\n    "));
}
