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
 */

import { h, hydrate } from "preact";
import type { VNode } from "preact";
import { signal } from "@preact/signals";
import type { Signal } from "@preact/signals";
import { CommentStore } from "../comments.js";
import { dispatchEvent, initialState } from "./dispatch.js";
import type { RuntimeState } from "./dispatch.js";
import type { AdapterContext, DsModule, FocusAdapter } from "../adapters/types.js";
import type { ComponentSection, Contract, JsonValue } from "../types.js";

/** The adapter seam erases prop types; the runtime only moves VNodes. */
/* eslint-disable-next-line @typescript-eslint/no-explicit-any */
type AnyVNode = VNode<any>;

export interface StartOptions {
  readonly adapters: ReadonlyMap<string, FocusAdapter>;
  readonly ds: DsModule;
  /** Contract projection of the island closure: signals and events only. */
  readonly contracts: ReadonlyMap<string, Contract>;
  readonly root?: Document;
}

interface InstanceNode {
  readonly section: ComponentSection;
  readonly contract: Contract;
  readonly depth: number;
  readonly children: Map<string, InstanceNode[]>;
}

function instanceOf(section: ComponentSection, depth: number, contracts: ReadonlyMap<string, Contract>): InstanceNode {
  const contract = contracts.get(section.component);
  if (contract === undefined) throw new Error(`unknown component ${section.component}`);
  const children = new Map<string, InstanceNode[]>();
  for (const [slot, list] of Object.entries(section.slots ?? {})) {
    const instances: InstanceNode[] = [];
    for (const node of list) {
      // A string slot child is text, not an instance (spec §5); nothing to hydrate.
      if (typeof node === "string") continue;
      instances.push(instanceOf(node, depth + 1, contracts));
    }
    children.set(slot, instances);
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
  for (const { name, value } of initialState(node.contract, node.section)) {
    into.set(`${node.section.id}\u0000${name}`, signal(value));
  }
  for (const list of node.children.values()) for (const child of list) collectSignals(child, into);
}

interface RenderScope {
  readonly adapters: ReadonlyMap<string, FocusAdapter>;
  readonly ds: DsModule;
  readonly signals: Map<string, Signal<JsonValue>>;
  readonly doc: Document;
  readonly errors: string[];
  readonly island: HTMLElement;
}

function focusAnchor(doc: Document, anchor: string): void {
  const target = doc.getElementById(`anchor-${anchor}`);
  if (target === null) return;
  target.scrollIntoView({ block: "start" });
  target.focus({ preventScroll: true });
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
    children: (slot: string) => (node.children.get(slot) ?? []).map((child) => renderInstance(child, scope)),
    onEvent: (event: string, payload: unknown) => {
      const outcome = dispatchEvent({
        contract: node.contract,
        section: node.section,
        event,
        payload: payload as JsonValue,
        state,
        hooks: { navigate: (anchor) => focusAnchor(scope.doc, anchor) },
      });
      if (outcome.ok) return;
      scope.errors.push(`${node.section.id}/${event}: ${outcome.code} ${outcome.detail}`);
      scope.island.setAttribute("data-focus-runtime-error", outcome.code);
      // eslint-disable-next-line no-console
      console.debug(`[focus] refused ${event} on ${node.section.id}: ${outcome.code} ${outcome.detail}`);
    },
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

function hydrateIsland(element: HTMLElement, options: StartOptions): void {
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

/** Wire the comment panel: memory only, export on demand (owner OD3). */
export function startComments(doc: Document): CommentStore | null {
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

  const exportAs = (format: "json" | "yaml"): void => {
    if (store.size === 0) {
      say("Aucun brouillon à exporter.");
      return;
    }
    if (output === null) {
      output = doc.createElement("pre");
      output.className = "focus-comments__output";
      panel.append(output);
    }
    output.setAttribute("data-focus-comment-output", format);
    output.textContent = format === "json" ? store.toJson() : store.toYaml();
    say(`${store.size} brouillon(s) exporté(s) en ${format === "json" ? "JSON" : "YAML"} — copiez le bloc ci-dessous, rien n'a quitté la page.`);
  };

  addButton?.addEventListener("click", () => {
    const result = store.add({ anchor: anchorSelect?.value ?? "", body: body?.value ?? "" });
    if (!result.ok) {
      say(`Refusé : ${result.refusal.code}.`);
      return;
    }
    if (body !== null) body.value = "";
    render();
    say(`${store.size} brouillon(s) en mémoire.`);
  });

  for (const button of panel.querySelectorAll<HTMLButtonElement>("[data-focus-comment-export]")) {
    const format = button.getAttribute("data-focus-comment-export");
    button.addEventListener("click", () => exportAs(format === "yaml" ? "yaml" : "json"));
  }

  render();
  return store;
}

/** Entry point of the bundled client runtime. */
export function start(options: StartOptions): void {
  const doc = options.root ?? document;
  for (const element of doc.querySelectorAll<HTMLElement>("[data-focus-island]")) hydrateIsland(element, options);
  startComments(doc);
  doc.documentElement.setAttribute("data-focus-islands-ready", "true");
}
