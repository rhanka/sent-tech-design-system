import "../../../../themes/css/sent-tech.css";
import "./dossier-page.css";
import { baseDigest } from "@sentropic/focus/editing";
import { assertFocusDocument } from "@sentropic/focus/validate";
import type { ProfilePainterKey } from "@sentropic/diagram-canvas/profile-painters";
import { renderMarkdown } from "../markdown/minimal-markdown.js";
import { createDegradedDossierDiagram, createDossierDiagram, type DossierDiagramLive } from "./engines/dossier-diagrams.js";
import { validateDossierViews } from "../../focus-diagrams/dossier-views.js";
import { collectSectionProfilePainters } from "../../focus-diagrams/profile-painters.js";
import { connectDossier, renderDossierContent, renderMarkdownToSafeHtml } from "./engines/focus-renderer.js";
import { renderFocusSnapshot } from "./engines/focus-snapshot.js";
import { dispatchIntent } from "./intents.js";
import { mountDossierReview } from "./dossier-review-mount.js";
import type { DossierReviewMount, DossierReviewOptions } from "./dossier-review-mount.js";
import type { EvalLineageProjection } from "../../focus-diagrams/eval-lineage.js";

export { mountDossierReview };
export type { DossierReviewMount, DossierReviewOptions, DossierReviewMode } from "./dossier-review-mount.js";

export interface DossierMountOptions {
  /** Optional review layer: mounted by the kit for the host (same tree). */
  review?: Omit<DossierReviewOptions, "artifactVersion"> & { artifactVersion?: string };
}

export interface DossierMount {
  readonly reviewRoot: HTMLElement | null;
  readonly review: DossierReviewMount | null;
  render(document: unknown, options?: DossierRenderOptions): void;
  destroy(): void;
}

export interface DossierRenderOptions {
  readonly views?: unknown;
  readonly manifest?: unknown;
  /** Optional interactive provenance, keyed by Focus diagram section ID. */
  readonly lineage?: ReadonlyMap<string, EvalLineageProjection>;
  /** Profile painter chunks that failed to load; affected diagrams degrade individually. */
  readonly failedPainters?: ReadonlyMap<ProfilePainterKey, Error>;
}

export interface DossierReadyDetail {
  readonly reviewRoot: HTMLElement;
}

/** Mount in the host's light DOM. Load the dossier stylesheet in the host page. */
export function mountDossier(host: HTMLElement, options?: DossierMountOptions): DossierMount {
  let rendered: ReturnType<typeof renderDossierContent> | undefined;
  let diagrams = new Map<string, DossierDiagramLive>();
  let review: DossierReviewMount | null = null;
  let destroyed = false;
  const view = host.ownerDocument.defaultView;
  const reviewOptions = options?.review;

  function followFragment(): void {
    const root = rendered?.reviewRoot;
    const hash = view?.location.hash;
    if (root === undefined || hash === undefined || hash.length < 2) return;
    let id: string;
    try {
      id = decodeURIComponent(hash.slice(1));
    } catch {
      return;
    }
    const target = Array.from(root.querySelectorAll<HTMLElement>("[data-anchor-id]"))
      .find((element) => element.dataset.anchorId === id);
    if (target === undefined) return;

    for (let element: HTMLElement | null = target; element !== null && element !== root; element = element.parentElement) {
      if (element instanceof HTMLDetailsElement) element.open = true;
    }
    if (!target.hasAttribute("tabindex")) target.tabIndex = -1;
    target.scrollIntoView?.({ block: "start" });
    target.focus({ preventScroll: true });
  }

  function followCurrentLink(event: MouseEvent): void {
    if (event.defaultPrevented || event.button !== 0 || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    const link = event.target instanceof Element ? event.target.closest("a[href^='#']") : null;
    if (link !== null && rendered?.reviewRoot.contains(link) && link.getAttribute("href") === view?.location.hash) {
      followFragment();
    }
  }

  view?.addEventListener("hashchange", followFragment);
  host.addEventListener("click", followCurrentLink);

  function clear(): void {
    const previous = rendered;
    rendered = undefined;
    for (const diagram of diagrams.values()) diagram.destroy();
    diagrams.clear();
    previous?.destroy();
  }

  return {
    get reviewRoot() {
      return rendered?.reviewRoot ?? null;
    },
    get review() {
      return review;
    },
    render(document, renderOptions) {
      if (destroyed) throw new Error("The dossier mount has been destroyed");
      const validated = assertFocusDocument(document);
      const { ref, sections } = validated;
      const sectionCollision = sections.some((section) => section.id === ref ||
        (section.kind === "optionSet" && section.options.some(({ id }) => id === ref)));
      const evidence = "sources" in validated
        ? [...validated.sources, ...validated.citations, ...validated.evidenceGroups, ...validated.annexes] : [];
      if (sectionCollision || evidence.some(({ id }) => id === ref)) {
        throw new Error(`focus-anchor-equals-document-ref: ${ref} is reserved for the header anchor`);
      }
      const diagramSections = sections.filter((section) => section.kind === "diagram");
      const views = validateDossierViews(document, renderOptions?.manifest, renderOptions?.views, new Set(diagramSections.map(({ id }) => id)));
      const language = host.closest("[lang]")?.getAttribute("lang") ?? host.ownerDocument.documentElement.lang;
      const failedPainters = renderOptions?.failedPainters;
      const figures = new Map(diagramSections.map((section) => {
        const companion = views.get(section.id);
        const missing = failedPainters?.size
          ? collectSectionProfilePainters(section, companion).filter((key) => failedPainters.has(key))
          : [];
        if (missing.length > 0) {
          const detail = missing.map((key) => failedPainters!.get(key)?.message).filter(Boolean).join("; ");
          return [section.id, createDegradedDossierDiagram(host.ownerDocument, section, missing, detail)];
        }
        try {
          return [section.id, createDossierDiagram(host.ownerDocument, section, companion, renderOptions?.lineage?.get(section.id), language)];
        } catch (error) {
          const key = error instanceof Error
            ? (/^Profile painter "([a-z]+)" is not loaded$/.exec(error.message)?.[1] as ProfilePainterKey | undefined)
            : undefined;
          if (key !== undefined && failedPainters?.has(key)) {
            return [section.id, createDegradedDossierDiagram(host.ownerDocument, section, [key], failedPainters.get(key)?.message)];
          }
          throw error;
        }
      }));
      const drawings = new Map([...figures].map(([id, figure]) => [id, figure.root]));
      const snapshot = renderFocusSnapshot(validated, (source) => renderMarkdownToSafeHtml(renderMarkdown(source, true), true), drawings);
      const dispatch = (id: string) => dispatchIntent(host, "choose-option", id);
      clear();
      diagrams = figures;
      const current = snapshot === undefined
        ? renderDossierContent(host, validated, dispatch, "light", drawings)
        : connectDossier(host, snapshot, dispatch);
      rendered = current;
      for (const diagram of diagrams.values()) diagram.connect();
      // Mount or refresh the review layer only after validation and DOM
      // replacement succeed so a rejected document neither leaks a layer nor
      // overwrites the live layer's artifactVersion.
      if (reviewOptions !== undefined) {
        const version = reviewOptions.artifactVersion ?? baseDigest(document);
        if (review === null) {
          review = mountDossierReview(host, { ...reviewOptions, artifactVersion: version });
        } else {
          review.setArtifactVersion(version);
        }
      }
      host.dispatchEvent(new CustomEvent<DossierReadyDetail>("st-dossier-ready", {
        detail: { reviewRoot: current.reviewRoot },
        bubbles: true,
      }));
      if (rendered === current) followFragment();
    },
    destroy() {
      destroyed = true;
      view?.removeEventListener("hashchange", followFragment);
      host.removeEventListener("click", followCurrentLink);
      review?.destroy();
      review = null;
      clear();
    },
  };
}
