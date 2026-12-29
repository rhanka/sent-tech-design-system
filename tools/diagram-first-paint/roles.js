export async function mountRoleFixture(framework, target, props) {
  if (framework === 'preact') {
    const { h, render } = await import('preact');
    const { DiagramSceneFigure } = await import('@sentropic/design-system-preact');
    await import('@sentropic/design-system-preact/styles.css');
    render(h(DiagramSceneFigure, props), target);
  } else if (framework === 'react') {
    const { createElement } = await import('react');
    const { createRoot } = await import('react-dom/client');
    const { DiagramSceneFigure } = await import('@sentropic/design-system-react');
    await import('@sentropic/design-system-react/styles.css');
    createRoot(target).render(createElement(DiagramSceneFigure, props));
  } else if (framework === 'angular') {
    await import('@angular/compiler');
    const { createComponent, provideZonelessChangeDetection } = await import('@angular/core');
    const { createApplication } = await import('@angular/platform-browser');
    const { DiagramSceneFigure } = await import('@sentropic/design-system-angular');
    await import('@sentropic/design-system-angular/styles.css');
    const app = await createApplication({ providers: [provideZonelessChangeDetection()] });
    const ref = createComponent(DiagramSceneFigure, { environmentInjector: app.injector, hostElement: target });
    app.attachView(ref.hostView);
    for (const [key, value] of Object.entries(props)) ref.setInput(key, value);
    app.tick();
  } else if (framework === 'svg') {
    const { renderSceneSvg } = await import('@sentropic/diagram-canvas/diagram-render');
    const { cardLineMeasurer } = await import('@sentropic/diagram-canvas/diagramCardModel');
    target.innerHTML = renderSceneSvg({ ...props, measureLines: cardLineMeasurer(), collapsed: [],
      targetWidth: document.documentElement.clientWidth }, { phoneLegendsBelowFrame: "roles" }).svg;
  } else throw new Error(`Unknown framework: ${framework}`);
}
