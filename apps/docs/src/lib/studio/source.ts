import { mount, unmount, tick } from "svelte";
import type { StudioSlot } from "@sentropic/graph/studio";

import { locale } from "../locale.svelte";

const triggers = new WeakMap<Element, HTMLElement>();
// The public pack includes the citation thread, without the corpus files.
export const renderSource: StudioSlot = (target, { state, dataset, dispatch }) => {
  const source = state.source;
  if (!source) return;
  const root = target.closest(".st-studio") ?? target;
  const trigger = document.activeElement;
  if (trigger instanceof HTMLElement && root.contains(trigger) && !trigger.closest(".st-studio__source")) {
    triggers.set(root, trigger);
  }
  const fr = locale.value === "fr";
  const closeLabel = fr ? "Fermer la source" : "Close source viewer";
  const notice = fr ? "Extrait · Document intégral indisponible." : "Citation excerpt · Full source unavailable in this bundle.";
  let scope = source.scope;
  const nodes = new Map(dataset.graph?.nodes.map(n => [n.id, n]));
  const groups = state.selection.entities.flatMap(id => {
    const entity = nodes.get(id);
    if (!entity?.references?.length) return [];
    const order = new Map<string, number>();
    for (const ref of entity.references) if (!order.has(ref.file)) order.set(ref.file, order.size);
    const refs = [...entity.references].sort((a, b) =>
      order.get(a.file)! - order.get(b.file)! || (a.page ?? Infinity) - (b.page ?? Infinity));
    return [{ id, label: entity.label, refs: refs.map(r => ({
      id: r.id, rawRef: r.file, page: r.page, section: r.section, excerpt: r.quote,
    })) }];
  });
  const activeGroupIndex = groups.findIndex(g => g.id === source.owner);
  const activeIndex = groups[activeGroupIndex]?.refs.findIndex(r => r.id === source.id) ?? -1;
  let alive = true;
  let cleanup: (() => void) | undefined;
  const close = () => {
    dispatch({ type: "source", value: null });
    requestAnimationFrame(() => {
      const from = triggers.get(root);
      triggers.delete(root);
      if (from?.isConnected) from.focus();
      else root.querySelector<HTMLElement>(".st-studio__host")?.focus();
    });
  };
  void import("@sentropic/design-system-citation-svelte/CitedSourceViewer.svelte").then(async ({ default: Viewer }) => {
    if (!alive) return;
    const instance = mount(Viewer, {
      target, props: {
        groups, activeGroupIndex, activeIndex, scope: source.scope,
        onFocusChange: (owner, index) => {
          const ref = groups.find(group => group.id === owner)?.refs[index];
          if (alive && owner && ref) dispatch({ type: "source", value: { owner, id: ref.id, scope } });
        },
        onScopeChange: next => {
          scope = next;
          if (alive) dispatch({ type: "source", value: { ...source, scope } });
        },
        labels: fr ? { close: closeLabel, kicker: "Source citée", nextCitation: "Citation suivante",
          previousCitation: "Citation précédente", scopeToggle: "Portée" } : { entity: "Entity", selection: "Selection", open: "Open" },
        resolveSource: async ref => ({
          kind: "text",
          text: [notice, ref.section, ref.excerpt].filter(Boolean).join("\n\n"),
        }),
        onClose: close,
      },
    });
    cleanup = () => { void unmount(instance); };
    await tick();
    target.querySelector<HTMLElement>('[aria-label="' + closeLabel + '"]')?.focus();
  }).catch(() => { if (alive) close(); });
  return () => { alive = false; cleanup?.(); };
};
