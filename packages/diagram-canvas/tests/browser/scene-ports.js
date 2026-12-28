// Loaded only by the --compiled-ports browser run, after building the three libraries.
import "@angular/compiler";
import { createApplication } from "@angular/platform-browser";
import { createComponent, provideZonelessChangeDetection } from "@angular/core";
import { createElement } from "react";
import { createRoot } from "react-dom/client";
import { h, render } from "preact";
import { DiagramSceneFigure as AngularFigure } from "../../../components-angular/dist/DiagramSceneFigure.js";
import { DiagramSceneFigure as ReactFigure } from "../../../components-react/dist/DiagramSceneFigure.js";
import { DiagramSceneFigure as PreactFigure } from "../../../components-preact/dist/DiagramSceneFigure.js";

let app;
export async function mountFigure(host, target, props) {
  if (host === "react") {
    await import("../../../components-react/dist/styles.css");
    createRoot(target).render(createElement(ReactFigure, props));
  } else if (host === "preact") {
    await import("../../../components-preact/dist/styles.css");
    render(h(PreactFigure, props), target);
  } else {
    await import("../../../components-angular/dist/styles.css");
    app ??= await createApplication({ providers: [provideZonelessChangeDetection()] });
    const ref = createComponent(AngularFigure, { environmentInjector: app.injector, hostElement: target });
    for (const [key, value] of Object.entries(props)) ref.setInput(key, value);
    app.attachView(ref.hostView);
    ref.changeDetectorRef.detectChanges();
  }
}
