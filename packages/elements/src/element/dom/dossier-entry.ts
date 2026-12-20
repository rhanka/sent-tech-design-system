import "../../../../themes/css/sent-tech.css";
import "./dossier-page.css";
import { baseDigest, canonicalJson } from "@sentropic/focus/editing";
import { dossierManifestViews } from "../../focus-diagrams/dossier-views.js";
import { isRecord } from "../../focus-diagrams/diagram-source.js";
import { ensureHttpProfilePainters, ensureOfflineProfilePainters } from "./dossier-painter-loader.js";
import { mountDossier } from "./dossier-mount.js";
import { mountDossierReview } from "./dossier-review-mount.js";

function readEmbedded(host: HTMLElement, name: "document" | "manifest" | "views"): string | undefined {
  const script = host.ownerDocument.querySelector<HTMLScriptElement>(`script[data-st-dossier-${name}]`);
  if (script === null) return undefined;
  const bytes = Uint8Array.from(atob(script.textContent ?? ""), (character) => character.charCodeAt(0));
  return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
}

async function readFile(host: HTMLElement, name: string): Promise<string> {
  const response = await fetch(new URL(`./${name}`, host.ownerDocument.baseURI), { mode: "same-origin" });
  if (!response.ok) throw new Error(`${name} request failed with status ${response.status}`);
  return response.text();
}

function parseViews(source: string | undefined): unknown {
  if (source === undefined) return undefined;
  const parsed: unknown = JSON.parse(source);
  if (source !== canonicalJson(parsed)) throw new Error("views.json must contain canonical JSON bytes");
  return parsed;
}

async function renderPage(host: HTMLElement, dossier: ReturnType<typeof mountDossier>): Promise<unknown> {
  const embedded = readEmbedded(host, "document");
  if (embedded !== undefined) {
    const input: unknown = JSON.parse(embedded);
    const manifest = readEmbedded(host, "manifest");
    const views = parseViews(readEmbedded(host, "views"));
    const { failed } = ensureOfflineProfilePainters(input, views);
    dossier.render(input, {
      manifest: manifest === undefined ? undefined : JSON.parse(manifest),
      views,
      failedPainters: failed,
    });
    return input;
  }
  const input: unknown = JSON.parse(await readFile(host, "dossier.json"));
  if (!isRecord(input) || !Array.isArray(input.sections) ||
      !input.sections.some((section: unknown) => isRecord(section) && section.kind === "diagram")) {
    dossier.render(input);
    return input;
  }
  const manifest: unknown = JSON.parse(await readFile(host, "focus.manifest.json"));
  const views = dossierManifestViews(manifest) === undefined ? undefined : parseViews(await readFile(host, "views.json"));
  const { failed } = await ensureHttpProfilePainters(input, views);
  dossier.render(input, {
    manifest,
    views,
    failedPainters: failed,
  });
  return input;
}

interface ReviewGlobal {
  readonly adapter: import("@sentropic/design-system-review-core").CommentsAdapter;
  readonly tenant: string;
  readonly target: { readonly kind: "artifact"; readonly id: string };
  readonly currentUser: import("@sentropic/design-system-review-core").CollaborationActor;
  readonly mode?: "view" | "review";
}

function bootErrorMessage(error: unknown): string {
  // Surface the error detail — a DossierDiagramError already names the failing
  // diagram and the missing companion ("Diagram \"parcours\": A scene or a
  // views companion is required") — instead of a silent generic notice.
  if (error instanceof Error) return `The dossier could not be loaded: ${error.message}`;
  return "The dossier could not be loaded.";
}

async function start(host: HTMLElement): Promise<void> {
  const dossier = mountDossier(host);
  try {
    const document = await renderPage(host, dossier);
    // The host (Focus Web) may expose an adapter before this module runs.
    // Without one no review layer is mounted and reading is unchanged.
    const review = (globalThis as { __stDossierReview?: unknown }).__stDossierReview as
      | ReviewGlobal
      | undefined;
    if (review !== undefined && review.adapter !== undefined) {
      mountDossierReview(host, {
        adapter: review.adapter,
        tenant: review.tenant,
        target: review.target,
        artifactVersion: baseDigest(document),
        currentUser: review.currentUser,
        ...(review.mode === undefined ? {} : { mode: review.mode }),
      });
    }
  } catch (error) {
    // Never swallow a boot error silently: log it so the console names the
    // failing diagram and the missing companion, and show the same detail.
    console.error("Focus dossier boot failed:", error);
    dossier.destroy();
    const notice = host.ownerDocument.createElement("p");
    notice.setAttribute("role", "alert");
    notice.textContent = bootErrorMessage(error);
    host.replaceChildren(notice);
  } finally {
    host.removeAttribute("aria-busy");
  }
}

const page = globalThis.document?.querySelector<HTMLElement>("[data-st-dossier-page]");
if (page !== undefined && page !== null) void start(page);
