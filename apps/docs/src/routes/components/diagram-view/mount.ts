import type { DiagramViewProps } from "@sentropic/diagram-canvas/views/host";
import type { FrameworkId } from "$lib/framework.svelte";

export type ViewFramework = FrameworkId | "preact";

/** The page owns the mount point. Each tab loads its own public entry only. */
export async function mountView(
  name: Exclude<ViewFramework, "svelte">, target: HTMLElement, props: DiagramViewProps,
): Promise<() => void> {
  switch (name) {
    case "react": {
      const [{ createRoot }, { createElement }, { DiagramView }] = await Promise.all([
        import("react-dom/client"), import("react"), import("@sentropic/design-system-react/diagram-view"),
      ]);
      const root = createRoot(target);
      root.render(createElement(DiagramView, props));
      return () => root.unmount();
    }
    case "preact": {
      const [{ render, h }, { DiagramView }] = await Promise.all([
        import("preact"), import("@sentropic/design-system-preact/diagram-view"),
      ]);
      render(h(DiagramView, props), target);
      return () => render(null, target);
    }
    case "vue": {
      const [{ createApp }, { DiagramView }] = await Promise.all([
        import("vue"), import("@sentropic/design-system-vue/diagram-view"),
      ]);
      const app = createApp(DiagramView, { ...props });
      app.mount(target);
      return () => app.unmount();
    }
    case "angular": {
      const [{ createApplication }, core, { DiagramView }] = await Promise.all([
        import("@angular/platform-browser"), import("@angular/core"), import("@sentropic/design-system-angular/diagram-view"),
      ]);
      const app = await createApplication({ providers: [core.provideZonelessChangeDetection()] });
      const ref = core.createComponent(DiagramView, { environmentInjector: app.injector, hostElement: target });
      for (const [key, value] of Object.entries(props)) ref.setInput(key, value);
      app.attachView(ref.hostView);
      app.tick();
      return () => app.destroy();
    }
  }
}
