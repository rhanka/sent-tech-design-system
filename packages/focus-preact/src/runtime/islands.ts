/**
 * The client half: Signals islands, and the comment drafts.
 *
 * WHAT IT DOES NOT DO
 * No fetch, no XHR, no WebSocket, no dynamic import, no `innerHTML`, no
 * `<script>` injection, no `localStorage`. The export is a single document that
 * opens from `file://`, so every byte it needs is already inside it; anything
 * reached over the network would break that promise, and the CSP the builder
 * ships forbids it anyway.
 *
 * HOW A DOM READER DEGRADES
 * The server render is complete: every table row, every tab panel, every piece
 * of evidence is in the static HTML. Hydration only *adds* behaviour on top of
 * that markup (sorting, filtering, tab switching, drafts). If this file never
 * runs, the document stays fully readable; the only thing lost is the ability
 * to operate it.
 *
 * WHAT AN ISLAND IS
 * Every outermost interactive component becomes one hydration root, written by
 * the server render as `[data-focus-island]` with its validated ComponentSection
 * subtree in `data-focus-init`. Nested interactive components hydrate inside
 * that root, never as a second root, so Preact never adopts the same DOM twice.
 *
 * WHAT HYDRATION MUST NOT LOSE
 * Slot text (spec §5 `SlotChild ::= Component | String`) is part of the
 * document, so a hydrated subtree renders it exactly where the static render
 * put it. A string child is a text VNode, not a skipped node.
 */

import { h, hydrate } from "preact";
import type { VNode } from "preact";
import { signal } from "@preact/signals";
import type { Signal } from "@preact/signals";
import { CommentStore } from "../comments.js";
import { dispatchEvent, initialState } from "./dispatch.js";
import type { GestureEvidence, RuntimeState } from "./dispatch.js";
import type { AdapterContext, DsModule, FocusAdapter } from "../adapters/types.js";
import { componentIdOfRef } from "../types.js";
import type { ComponentSection, Contract, JsonValue } from "../types.js";

/** The adapter seam erases prop types; the runtime only moves VNodes. */
/* eslint-disable-next-line @typescript-eslint/no-explicit-any */
type AnyVNode = VNode<any>;

export interface StartOptions {
  readonly adapters: ReadonlyMap<string, FocusAdapter>;
  readonly ds: DsModule;
  /** Contract projection of the island closure: signals and events only. */
  readonly contracts: ReadonlyMap<string, Contract>;
  /** Verified assets of the dossier, already embedded as `data:` URLs. */
  readonly assets?: ReadonlyMap<string, string>;
  readonly root?: Document;
}

/** A slot child of a hydrated instance: text stays text (spec §5). */
type ChildNode = InstanceNode | string;

interface InstanceNode {
  readonly section: ComponentSection;
  readonly contract: Contract;
  readonly depth: number;
  readonly children: Map<string, ChildNode[]>;
}

/**
 * Resolve the component of a section to its canonical id (spec §1).
 *
 * The render plan already carries canonical ids; this second resolution is the
 * hydration boundary's own defence, because a payload that reached the DOM from
 * anywhere else may still hold the logical `ui://sentropic/components/<Id>`
 * form, and a `Map` lookup on the raw reference would fail silently.
 */
function contractOf(section: ComponentSection, contracts: ReadonlyMap<string, Contract>): Contract {
  const id = componentIdOfRef(section.component);
  const contract = id === null ? undefined : contracts.get(id);
  if (contract === undefined) throw new Error(`unknown component ${section.component}`);
  return contract;
}

function instanceOf(section: ComponentSection, depth: number, contracts: ReadonlyMap<string, Contract>): InstanceNode {
  const contract = contractOf(section, contracts);
  const children = new Map<string, ChildNode[]>();
  for (const [slot, list] of Object.entries(section.slots ?? {})) {
    const nodes: ChildNode[] = [];
    for (const node of list) {
      // A string slot child is text, not an instance (spec §5): it keeps its
      // place in the hydrated tree instead of disappearing.
      nodes.push(typeof node === "string" ? node : instanceOf(node, depth + 1, contracts));
    }
    children.set(slot, nodes);
  }
  return { section, contract, depth, children };
}

/**
 * Per-instance Signals.
 *
 * State belongs to an instance, not to the island: two DataTables in the same
 * evidence tab each keep their own sort order and their own filter. Signals are
 * therefore keyed `${sectionId}\u0000${name}`, and an adapter only ever sees the
 * keys of its own instance.
 */
class SignalState implements RuntimeState {
  constructor(
    private readonly signals: Map<string, Signal<JsonValue>>,
    private readonly instanceId: string,
  ) {}

  private keyOf(name: string): string {
    return `${this.instanceId}\u0000${name}`;
  }

  get(name: string): JsonValue | undefined {
    return this.signals.get(this.keyOf(name))?.value;
  }

  set(name: string, value: JsonValue): void {
    const target = this.signals.get(this.keyOf(name));
    if (target !== undefined) target.value = value;
  }

  names(): string[] {
    const prefix = `${this.instanceId}\u0000`;
    return [...this.signals.keys()].filter((key) => key.startsWith(prefix)).map((key) => key.slice(prefix.length));
  }
}

function collectSignals(node: InstanceNode, into: Map<string, Signal<JsonValue>>): void {
  const seeded = initialState(node.contract, node.section);
  if (!seeded.ok) throw new Error(`instance ${node.section.id} has no initial state: ${seeded.code} ${seeded.detail}`);
  for (const { name, value } of seeded.values) into.set(`${node.section.id}\u0000${name}`, signal(value));
  for (const list of node.children.values()) {
    for (const child of list) if (typeof child !== "string") collectSignals(child, into);
  }
}

interface RenderScope {
  readonly adapters: ReadonlyMap<string, FocusAdapter>;
  readonly ds: DsModule;
  readonly signals: Map<string, Signal<JsonValue>>;
  readonly doc: Document;
  readonly errors: string[];
  readonly island: HTMLElement;
  readonly assets: ReadonlyMap<string, string>;
  readonly exportComments: (format: "json" | "yaml", gesture: GestureEvidence) => void;
}

function focusAnchor(doc: Document, anchor: string): void {
  const target = doc.getElementById(`anchor-${anchor}`);
  if (target === null) return;
  target.scrollIntoView({ block: "start" });
  target.focus({ preventScroll: true });
}

/** Device-independent evidence for one DOM event, never inferred. */
function gestureOf(event: unknown): GestureEvidence {
  const trusted = typeof event === "object" && event !== null && (event as { isTrusted?: unknown }).isTrusted === true;
  return { isTrusted: trusted };
}

function renderInstance(node: InstanceNode, scope: RenderScope): AnyVNode {
  const adapter = scope.adapters.get(node.contract.id);
  if (adapter === undefined) return h("div", { class: "focus-unsupported" }, `${node.contract.id} has no adapter`);
  const state = new SignalState(scope.signals, node.section.id);
  const context: AdapterContext = {
    h,
    ds: scope.ds,
    id: node.section.id,
    depth: node.depth,
    interactive: true,
    anchored: node.depth > 1,
    values: node.section.props.values,
    state: new Proxy(
      {},
      {
        get: (_target, property: string) => (typeof property === "string" ? state.get(property) : undefined),
        has: (_target, property: string) => state.names().includes(property),
        ownKeys: () => state.names(),
        getOwnPropertyDescriptor: () => ({ enumerable: true, configurable: true }),
      },
    ) as { [key: string]: never },
    children: (slot: string) =>
      (node.children.get(slot) ?? []).map((child) => (typeof child === "string" ? child : renderInstance(child, scope))),
    onEvent: (event: string, payload: unknown, gesture?: GestureEvidence) => {
      const outcome = dispatchEvent({
        contract: node.contract,
        section: node.section,
        event,
        payload: payload as JsonValue,
        state,
        hooks: {
          navigate: (anchor) => focusAnchor(scope.doc, anchor),
          // The descriptor `{action:"exportComments", format}` reaches the one
          // trusted export routine, and it carries the gesture it was given.
          exportComments: (format) => scope.exportComments(format, gesture ?? { isTrusted: false }),
        },
        ...(gesture === undefined ? {} : { gesture }),
      });
      if (outcome.ok) return;
      scope.errors.push(`${node.section.id}/${event}: ${outcome.code} ${outcome.detail}`);
      scope.island.setAttribute("data-focus-runtime-error", outcome.code);
      // eslint-disable-next-line no-console
      console.debug(`[focus] refused ${event} on ${node.section.id}: ${outcome.code} ${outcome.detail}`);
    },
    assetUrl: (assetId: string) => scope.assets.get(assetId) ?? null,
    accessibleName: node.section.accessibleName,
    caption: node.section.caption,
  };
  return adapter.render(context) as AnyVNode;
}

/**
 * Hide the inactive tab panels once the widget is live.
 *
 * SSR deliberately hides nothing: a reader without JavaScript must see every
 * panel, and Preact's hydration pass does not apply attributes (it only binds
 * listeners), so the announced state would never reach the DOM on its own.
 * This pass reads the rendered ARIA state and mirrors it as `hidden`; later
 * tab changes go through the normal Preact diff.
 */
function syncTabsVisibility(element: HTMLElement): void {
  const panels = [...element.querySelectorAll<HTMLElement>('[role="tabpanel"]')];
  if (panels.length === 0) return;
  for (const tab of element.querySelectorAll<HTMLElement>('[role="tab"][aria-selected="true"]')) {
    const controlled = tab.getAttribute("aria-controls");
    for (const panel of panels) {
      if (controlled === null) continue;
      panel.toggleAttribute("hidden", panel.id !== controlled);
    }
  }
}

/**
 * Every instance carries a stable anchor target (spec §5 "Anchors", R1–R6).
 *
 * The server render writes `id="anchor-<id>"` on the root article and on every
 * nested adapter root; this pass repairs a document whose nested markup arrived
 * without one, so `navigateAnchor` reaches an instance that was rendered by an
 * older or third-party builder. It never renames an existing target.
 */
function ensureAnchorTargets(doc: Document): void {
  for (const element of doc.querySelectorAll<HTMLElement>("[data-focus-anchor]")) {
    const anchor = element.getAttribute("data-focus-anchor");
    if (anchor === null || anchor === "") continue;
    if (doc.getElementById(`anchor-${anchor}`) !== null) continue;
    element.setAttribute("id", `anchor-${anchor}`);
  }
}

function hydrateIsland(element: HTMLElement, options: StartOptions, exportComments: RenderScope["exportComments"]): void {
  const raw = element.getAttribute("data-focus-init");
  if (raw === null) return;
  let section: ComponentSection;
  try {
    section = JSON.parse(raw) as ComponentSection;
  } catch {
    element.setAttribute("data-focus-runtime-error", "ISLAND_INIT_UNREADABLE");
    return;
  }
  const scope: RenderScope = {
    adapters: options.adapters,
    ds: options.ds,
    signals: new Map(),
    doc: options.root ?? element.ownerDocument,
    errors: [],
    island: element,
    assets: options.assets ?? new Map(),
    exportComments,
  };
  try {
    const root = instanceOf(section, 1, options.contracts);
    collectSignals(root, scope.signals);
    const IslandRoot = (): AnyVNode => renderInstance(root, scope);
    hydrate(h(IslandRoot, null), element);
    syncTabsVisibility(element);
    element.setAttribute("data-focus-hydrated", "true");
  } catch (error) {
    element.setAttribute("data-focus-runtime-error", "ISLAND_HYDRATION_FAILED");
    // eslint-disable-next-line no-console
    console.debug(`[focus] island ${section.id} not hydrated: ${String(error)}`);
  }
}

interface AnchorInfo {
  readonly id: string;
  readonly component: string | null;
}

function anchorsOf(doc: Document): AnchorInfo[] {
  const out = new Map<string, string | null>();
  for (const element of doc.querySelectorAll<HTMLElement>("[data-focus-anchor]")) {
    const id = element.getAttribute("data-focus-anchor");
    if (id === null || id === "") continue;
    const island = element.closest<HTMLElement>("[data-focus-island]");
    const component = island?.getAttribute("data-focus-island") ?? null;
    if (!out.has(id)) out.set(id, component);
  }
  return [...out.entries()].map(([id, component]) => ({ id, component }));
}

/** What the comment panel exposes to the rest of the runtime. */
export interface CommentPanel {
  readonly store: CommentStore;
  /** One gesture-checked export routine: buttons and action descriptors share it. */
  exportComments(format: "json" | "yaml", gesture: GestureEvidence): boolean;
}

/**
 * Wire the comment panel: memory only, export on demand (owner OD3, spec §6.4).
 *
 * The export is refused without a trusted user activation — a click the browser
 * reports as `isTrusted`, never a timer, a script call or a hydrated descriptor
 * that forgot to carry its event.
 */
export function startComments(doc: Document): CommentPanel | null {
  const panel = doc.querySelector<HTMLElement>("[data-focus-comment-list]")?.closest<HTMLElement>(".focus-comments") ?? null;
  if (panel === null) return null;
  const anchors = anchorsOf(doc);
  const components: { [anchor: string]: string } = {};
  for (const anchor of anchors) if (anchor.component !== null) components[anchor.id] = anchor.component;
  const store = new CommentStore({ anchors: anchors.map((anchor) => anchor.id), components });
  const list = panel.querySelector<HTMLElement>("[data-focus-comment-list]");
  const anchorSelect = panel.querySelector<HTMLSelectElement>("[data-focus-comment-anchor]");
  const body = panel.querySelector<HTMLTextAreaElement>("[data-focus-comment-body]");
  const addButton = panel.querySelector<HTMLButtonElement>("[data-focus-comment-add]");
  const status = panel.querySelector<HTMLElement>("[data-focus-comment-status]");
  let output = panel.querySelector<HTMLElement>("[data-focus-comment-output]");

  const say = (text: string): void => {
    if (status !== null) status.textContent = text;
  };

  const render = (): void => {
    if (list === null) return;
    list.replaceChildren(
      ...store.list().map((draft) => {
        const item = doc.createElement("li");
        item.className = "focus-comments__item";
        item.setAttribute("data-focus-comment-seq", String(draft.seq));
        const anchor = doc.createElement("span");
        anchor.className = "focus-comments__itemAnchor";
        anchor.textContent = draft.anchor;
        const text = doc.createElement("span");
        text.textContent = draft.body;
        item.append(anchor, text);
        return item;
      }),
    );
  };

  const exportComments = (format: "json" | "yaml", gesture: GestureEvidence): boolean => {
    if (gesture.isTrusted !== true) {
      say("Export refusé : un geste explicite est requis.");
      return false;
    }
    if (store.size === 0) {
      say("Aucun brouillon à exporter.");
      return false;
    }
    if (output === null) {
      output = doc.createElement("pre");
      output.className = "focus-comments__output";
      panel.append(output);
    }
    output.setAttribute("data-focus-comment-output", format);
    output.textContent = format === "json" ? store.toJson() : store.toYaml();
    say(`${store.size} brouillon(s) exporté(s) en ${format === "json" ? "JSON" : "YAML"} — copiez le bloc ci-dessous, rien n'a quitté la page.`);
    return true;
  };

  addButton?.addEventListener("click", (event) => {
    if (gestureOf(event).isTrusted !== true) {
      say("Ajout refusé : un geste explicite est requis.");
      return;
    }
    const result = store.add({ anchor: anchorSelect?.value ?? "", body: body?.value ?? "" });
    if (!result.ok) {
      say(`Refusé : ${result.refusal.code}.`);
      return;
    }
    if (body !== null) body.value = "";
    render();
    // Every draft is accepted (owner decision « Toujours accepter »); the store
    // only reports that the retained memory has passed its documented ceiling.
    say(result.warning === undefined ? `${store.size} brouillon(s) en mémoire.` : `${store.size} brouillon(s) — ${result.warning}`);
  });

  for (const button of panel.querySelectorAll<HTMLButtonElement>("[data-focus-comment-export]")) {
    const format = button.getAttribute("data-focus-comment-export") === "yaml" ? "yaml" : "json";
    button.addEventListener("click", (event) => {
      exportComments(format, gestureOf(event));
    });
  }

  render();
  return { store, exportComments };
}

/** Entry point of the bundled client runtime. */
export function start(options: StartOptions): void {
  const doc = options.root ?? document;
  const panel = startComments(doc);
  const exportComments: RenderScope["exportComments"] = (format, gesture) => {
    panel?.exportComments(format, gesture);
  };
  for (const element of doc.querySelectorAll<HTMLElement>("[data-focus-island]")) hydrateIsland(element, options, exportComments);
  ensureAnchorTargets(doc);
  doc.documentElement.setAttribute("data-focus-islands-ready", "true");
}
