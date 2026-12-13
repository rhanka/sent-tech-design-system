/**
 * Server-side rendering of a validated plan with the real Preact DS components.
 *
 * The renderer runs Preact's own diff against the minimal DOM of `dom.ts` and
 * serializes the result. It never interprets a document string as markup, and
 * it emits exactly one island container per outermost interactive component:
 * nested interactive components hydrate inside their ancestor's island, so two
 * hydration roots can never overlap.
 */

import { h, render } from "preact";
import type { VNode } from "preact";
import { withShimDocument } from "./dom.js";
import type { ShimNode } from "./dom.js";
import { serializeChildren } from "./serialize.js";
import { ADAPTERS } from "../adapters/index.js";
import type { DsModule } from "../adapters/types.js";
import { componentIdOfRef } from "../types.js";
import type { ComponentSection, ContractSnapshot, DossierSection, JsonValue } from "../types.js";
import { isTextInstance } from "../validate/index.js";
import type { AnchorEntry, RenderedInstance } from "../validate/index.js";

/** The adapter seam erases prop types, so the renderer only needs a VNode. */
/* eslint-disable-next-line @typescript-eslint/no-explicit-any */
type AnyVNode = VNode<any>;

export interface RenderOptions {
  title: string;
  subtitle?: string;
  snapshot: ContractSnapshot;
  ds: DsModule;
  plan: RenderedInstance[];
  preserved: { id: string; kind: string; path: string }[];
  anchors: AnchorEntry[];
  /**
   * Verified `data:` URL of every embedded asset, by declared asset id (§7.3).
   * Empty for a static preview: the exporter is the only producer, and the
   * renderer never reads a file or resolves a document string to a URL.
   */
  assets?: Readonly<Record<string, string>>;
}

export interface IslandDescriptor {
  component: string;
  anchor: string;
  init: string;
}

export interface RenderedDocument {
  /** Markup of `<body>`, static and complete. */
  body: string;
  islands: IslandDescriptor[];
  /** Every component in the plan: decides the CSS closure. */
  usedComponents: string[];
  /** Components inside island subtrees: decides the client JS closure. */
  islandComponents: string[];
  anchors: string[];
}

/** Preact render into the shim, then deterministic serialization. */
export function renderVNode(vnode: AnyVNode): string {
  return withShimDocument((document_) => {
    const container = document_.createElement("div");
    render(vnode, container as unknown as Element);
    return serializeChildren(container as unknown as ShimNode);
  });
}

/**
 * The section as the render plan carries it (review P1-5).
 *
 * A document may name a component with the derived logical id
 * `ui://sentropic/components/Card`; the plan, the manifest and the runtime all
 * work on the canonical `Card`, so the payload embedded for hydration is
 * normalised here rather than resolved again in the browser. Slot children are
 * normalised too: a nested instance is hydrated from the same payload.
 */
function canonicalSection(section: ComponentSection): JsonValue {
  const copy: { [key: string]: JsonValue } = { ...(section as unknown as { [key: string]: JsonValue }) };
  copy.component = componentIdOfRef(section.component) ?? section.component;
  const slots = section.slots;
  if (slots !== undefined) {
    const normalised: { [key: string]: JsonValue } = {};
    for (const [name, children] of Object.entries(slots)) {
      normalised[name] = (children as unknown as readonly DossierSection[]).map((child) =>
        typeof child === "string" ? child : canonicalSection(child as unknown as ComponentSection),
      );
    }
    copy.slots = normalised;
  }
  return copy;
}

function initPayload(instance: RenderedInstance): string {
  return JSON.stringify(canonicalSection(instance.section));
}

function instanceVNode(instance: RenderedInstance, ds: DsModule, assetUrl: (assetId: string) => string | null): AnyVNode {
  const adapter = ADAPTERS.get(instance.contract.id);
  const section = instance.section;
  if (adapter === undefined) {
    return h("div", { class: "focus-unsupported" }, `${instance.contract.id} has no adapter in this build`);
  }
  const children = (slot: string): unknown[] =>
    (instance.children.get(slot) ?? []).map((child) =>
      isTextInstance(child) ? child.text : instanceVNode(child, ds, assetUrl),
    );
  return adapter.render({
    h,
    ds,
    id: section.id,
    depth: instance.depth,
    interactive: false,
    // A root instance is anchored by its `<article>`; a nested one has no
    // wrapper of its own, so its adapter writes `id="anchor-<id>"` (§5, P2-7).
    anchored: instance.depth > 1,
    assetUrl,
    values: section.props.values,
    state: (section.props.state ?? {}) as { [key: string]: never },
    children,
    onEvent: () => {
      // Static render: the runtime rebinds events after hydration.
    },
    accessibleName: section.accessibleName ?? catalogLabel(instance),
    caption: section.caption ?? (typeof section.props.values.caption === "string" ? section.props.values.caption : undefined),
  }) as AnyVNode;
}

/** Catalog-driven accessible label: `Section id, Component name`. */
function catalogLabel(instance: RenderedInstance): string {
  const title = typeof instance.section.props.values.title === "string" ? instance.section.props.values.title : "";
  return title === "" ? `${instance.section.id}, ${instance.contract.id}` : title;
}

/** Does this instance need its own island container? */
function isIslandRoot(instance: RenderedInstance): boolean {
  return instance.contract.status !== "needs-work" && (instance.contract.signals ?? []).length + (instance.contract.events ?? []).length > 0;
}

function collect(instance: RenderedInstance, used: Set<string>, islandUsed: Set<string>, insideIsland: boolean): IslandDescriptor[] {
  used.add(instance.contract.id);
  const islands: IslandDescriptor[] = [];
  const interactiveHere = insideIsland || isIslandRoot(instance);
  if (interactiveHere) islandUsed.add(instance.contract.id);
  if (!insideIsland && isIslandRoot(instance)) {
    islands.push({ component: instance.contract.id, anchor: instance.section.id, init: initPayload(instance) });
  }
  for (const list of instance.children.values()) {
    for (const child of list) {
      if (isTextInstance(child)) continue;
      islands.push(...collect(child, used, islandUsed, interactiveHere));
    }
  }
  return islands;
}

function rootVNode(instance: RenderedInstance, ds: DsModule, assetUrl: (assetId: string) => string | null): AnyVNode {
  // `interactive: false` is deliberate: the static render must be the inert
  // variant (all tab panels visible, no listeners), because a reader without
  // JavaScript only ever sees this markup.
  const inner = instanceVNode(instance, ds, assetUrl);
  if (!isIslandRoot(instance)) {
    return h("article", { class: "focus-section", "data-focus-anchor": instance.section.id, id: `anchor-${instance.section.id}` }, inner);
  }
  return h(
    "article",
    { class: "focus-section", "data-focus-anchor": instance.section.id, id: `anchor-${instance.section.id}` },
    h(
      "div",
      {
        class: "focus-island",
        "data-focus-island": instance.contract.id,
        "data-focus-anchor": instance.section.id,
        "data-focus-contract": instance.contract.contractDigest,
        "data-focus-init": initPayload(instance),
      },
      inner,
    ),
  );
}

function commentsPanel(anchors: AnchorEntry[]): AnyVNode {
  const options = anchors
    .filter((anchor) => anchor.kind === "component")
    .map((anchor) => h("option", { value: anchor.id, key: anchor.id }, `${anchor.id} — ${anchor.id}`));
  return h("section", { class: "focus-comments", id: "focus-comments", "aria-labelledby": "focus-comments-title" }, [
    h("h2", { class: "focus-comments__title", id: "focus-comments-title", key: "title" }, "Commentaires hors ligne"),
    h(
      "p",
      { class: "focus-comments__note", key: "note" },
      "Les brouillons restent en mémoire dans cette page, indexés par ancre. Rien n'est envoyé : l'export JSON ou YAML est explicite et se fait à la demande.",
    ),
    h("div", { class: "focus-comments__form", key: "form" }, [
      h("label", { class: "focus-comments__field", key: "anchor" }, [
        h("span", null, "Ancre"),
        h("select", { class: "focus-comments__select", "data-focus-comment-anchor": true }, options),
      ]),
      h("label", { class: "focus-comments__field focus-comments__field--body", key: "body" }, [
        h("span", null, "Brouillon"),
        h("textarea", { class: "focus-comments__textarea", "data-focus-comment-body": true, rows: 3, placeholder: "Votre commentaire" }),
      ]),
      h("button", { type: "button", class: "focus-comments__button", "data-focus-comment-add": true, key: "add" }, "Ajouter le brouillon"),
    ]),
    h("ol", { class: "focus-comments__list", "data-focus-comment-list": true, key: "list" }),
    h("div", { class: "focus-comments__actions", key: "actions" }, [
      h(
        "button",
        { type: "button", class: "focus-comments__button focus-comments__button--secondary", "data-focus-comment-export": "json", key: "json" },
        "Exporter en JSON",
      ),
      h(
        "button",
        { type: "button", class: "focus-comments__button focus-comments__button--secondary", "data-focus-comment-export": "yaml", key: "yaml" },
        "Exporter en YAML",
      ),
      h("p", { class: "focus-comments__status", "data-focus-comment-status": true, "aria-live": "polite", key: "status" }),
    ]),
  ]);
}

/**
 * Roots of the tree. `ValidationResult.plan` is flattened (every instance, in
 * document order) because the anchor index and the manifest need all of them;
 * the renderer needs the roots, so nested instances are filtered out here by
 * identity rather than by depth guessing.
 */
export function rootInstances(plan: readonly RenderedInstance[]): RenderedInstance[] {
  const nested = new Set<RenderedInstance>();
  for (const instance of plan) {
    for (const list of instance.children.values()) {
      for (const child of list) if (!isTextInstance(child)) nested.add(child);
    }
  }
  return plan.filter((instance) => !nested.has(instance));
}

/** Render the complete static body of the dossier. */
export function renderDossier(options: RenderOptions): RenderedDocument {
  const roots = rootInstances(options.plan);
  const used = new Set<string>();
  const islandUsed = new Set<string>();
  const islands: IslandDescriptor[] = [];
  for (const instance of roots) islands.push(...collect(instance, used, islandUsed, false));

  const assets = options.assets ?? {};
  const assetUrl = (assetId: string): string | null => assets[assetId] ?? null;
  const subtitle = options.subtitle ?? `${roots.length} sections composées`;
  // The snapshot line is provenance, not reading: it is the digest a reviewer
  // checks, and in the header it competed with the title for no benefit. It
  // sits in a collapsed `<details>` at the end, still machine-readable.
  const provenance = `DS–Focus component contracts v1.0 · ${options.snapshot.id}@${options.snapshot.version} · ${options.snapshot.snapshotDigest}`;

  const body = h("div", { class: "focus-dossier" }, [
    h("header", { class: "focus-header", key: "header" }, [
      h("p", { class: "focus-header__eyebrow", key: "eyebrow" }, "Dossier de décision"),
      h("h1", { class: "focus-header__title", key: "title" }, options.title),
      subtitle === "" ? null : h("p", { class: "focus-header__subtitle", key: "subtitle" }, subtitle),
    ]),
    h("main", { class: "focus-main", id: "focus-main", key: "main" }, [
      ...roots.map((instance) => rootVNode(instance, options.ds, assetUrl)),
      ...options.preserved.map((section) =>
        h("section", { class: "focus-preserved", key: `preserved-${section.id}`, "data-focus-anchor": section.id }, [
          h("h2", { class: "focus-preserved__title" }, `Section ${section.kind} préservée`),
          h("p", { class: "focus-preserved__note" }, `L'ancre ${section.id} reste adressable ; le rendu de ce type de section reste celui du protocole Focus (F1 ne rend que les composants).`),
        ]),
      ),
    ]),
    commentsPanel(options.anchors),
    h("details", { class: "focus-provenance", key: "provenance" }, [
      h("summary", { class: "focus-provenance__summary" }, "Provenance"),
      h("p", { class: "focus-provenance__line" }, provenance),
    ]),
  ]);

  return {
    body: renderVNode(body as AnyVNode),
    islands,
    usedComponents: [...used].sort(),
    islandComponents: [...islandUsed].sort(),
    anchors: options.anchors.map((anchor) => anchor.id),
  };
}

export type { ComponentSection };
