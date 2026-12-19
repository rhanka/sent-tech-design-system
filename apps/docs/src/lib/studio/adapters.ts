import type { StudioProps } from "@sentropic/graph/studio";
export const frameworks = ["Svelte", "Vue", "Preact"] as const;
export type Framework = typeof frameworks[number];

export async function show(target: HTMLElement, framework: Framework, props: StudioProps, signal: AbortSignal) {
  if (framework === "Vue") {
    const [{ createApp }, { OntologyStudio }] = await Promise.all([
      import("vue"), import("@sentropic/design-system-vue/ontology-studio"),
    ]);
    if (signal.aborted) return;
    const app = createApp(OntologyStudio, { ...props });
    app.mount(target);
    return () => app.unmount();
  }
  if (framework === "Preact") {
    const [{ h, render }, { signal: reactive }, { OntologyStudio }] = await Promise.all([
      import("preact"), import("@preact/signals"), import("@sentropic/design-system-preact/ontology-studio"),
    ]);
    if (signal.aborted) return;
    render(h(OntologyStudio, { ...props, dataset: reactive(props.dataset) }), target);
    return () => render(null, target);
  }
  const [{ mount, unmount }, { OntologyStudio }] = await Promise.all([
    import("svelte"), import("@sentropic/design-system-svelte/ontology-studio"),
  ]);
  if (signal.aborted) return;
  const instance = mount(OntologyStudio, { target, props });
  return () => { void unmount(instance); };
}
