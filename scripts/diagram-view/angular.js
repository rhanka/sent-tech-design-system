import "@angular/compiler";
import { createApplication } from "@angular/platform-browser";
import { createComponent, provideZonelessChangeDetection, PLATFORM_ID } from "@angular/core";
import { DiagramView } from "../../packages/components-angular/dist/DiagramView.js";

let app;
export async function mount(target, props) {
  const server = typeof window === "undefined";
  app ??= await createApplication({ providers: [
    provideZonelessChangeDetection(),
    ...(server ? [{ provide: PLATFORM_ID, useValue: "server" }] : []),
  ] });
  const ref = createComponent(DiagramView, { environmentInjector: app.injector, hostElement: target });
  app.attachView(ref.hostView);
  let previous = {};
  const render = next => {
    for (const key of new Set([...Object.keys(previous), ...Object.keys(next)])) ref.setInput(key, next[key]);
    previous = next;
    app.tick();
  };
  render(props);
  return render;
}
