import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { assertFocusDocument } from "@sentropic/focus/validate";
import { prepareDossierDiagram } from "./focus-diagrams/diagram-layout.js";
import { readDossierScene } from "./focus-diagrams/diagram-source.js";
import { diagramFallbackUrl, diagramTitle } from "./focus-diagrams/diagram-svg.js";
import { validateDossierViews } from "./focus-diagrams/dossier-views.js";

export interface StandaloneDossier {
  /** Canonical UTF-8 JSON as supplied by the publisher. */
  readonly document: string;
  readonly manifest?: string;
  readonly views?: string;
}

function readKit(path: string): string {
  return readFileSync(new URL(`./focus-kit/${path}`, import.meta.url), "utf8").replace(/\r\n?/g, "\n");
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
      const scene = readDossierScene(section.id, section.scene ?? companions.get(section.id)?.scene);
      const title = diagramTitle(section);
      const { expanded } = prepareDossierDiagram(section.id, title, scene);
      const alt = title.replaceAll("&", "&amp;").replaceAll('"', "&quot;").replaceAll("<", "&lt;");
      return `<figure><img src="${diagramFallbackUrl(expanded.svg)}" alt="${alt}"></figure>`;
    });
    return `<noscript><div class="st-dossier__diagramNoScript" data-st-theme="sent-tech">${images.join("")}</div></noscript>`;
  } catch {
    // Keep assembling invalid documents so the browser can report its usual error.
    return "";
  }
}

/** Inline the packaged renderer and canonical input bytes for a file:// reader. */
export function assembleStandaloneDossier(input: StandaloneDossier): string {
  const { document, manifest, views } = input;
  const module = readKit("renderer/dossier.js").replace(/<\/script/gi, "<\\/script");
  const css = readKit("renderer/dossier.css");
  const csp = [
    "default-src 'none'",
    `script-src ${cspHash(module)}`,
    `style-src ${cspHash(css)}`,
    // The published figure embeds two constant style attributes in process
    // and ERD card SVGs. Keep those two values compatible with strict CSP.
    `style-src-attr 'unsafe-hashes' ${cspHash("font-family:var(--st-font-sans, Inter, system-ui, sans-serif)")} ${cspHash("color:var(--st-semantic-text-primary);font-family:var(--st-component-diagramErd-fontFamily);fill:currentColor")}`,
    "img-src data:",
    "worker-src 'none'",
    "base-uri 'none'",
    "form-action 'none'",
  ].join("; ");
  const islands = [["document", document], ["manifest", manifest], ["views", views]]
    .flatMap(([name, value]) => value === undefined ? [] : [
      `<script type="application/octet-stream" data-st-dossier-${name}>${Buffer.from(value).toString("base64")}</script>`,
    ]);

  return readKit("index.html")
    .replace("</main>", () => `</main>${noscriptDiagrams(input)}`)
    .replace('<link rel="stylesheet" href="./renderer/dossier.css">', () =>
      `<meta http-equiv="Content-Security-Policy" content="${csp}">\n    <style>${css}</style>`)
    .replace('<script type="module" src="./renderer/dossier.js"></script>', () =>
      [...islands, `<script type="module">${module}</script>`].join("\n    "));
}
