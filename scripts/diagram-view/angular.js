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
  const outputs = { onSelect: ref.instance.selection, onNavigate: ref.instance.navigation, onCollapsedChange: ref.instance.folds };
  const received = {};
  for (const [name, stream] of Object.entries(outputs)) {
    stream.subscribe(value => { received[name] = value; });
  }
  let previous = {};
  const render = next => {
    for (const key of new Set([...Object.keys(previous), ...Object.keys(next)])) {
      const handler = next[key];
      if (handler && outputs[key]) {
        ref.setInput(key, value => {
          handler(value);
          queueMicrotask(() => {
            if (received[key] !== value) throw Error("Missing Angular output " + key);
          });
        });
      } else ref.setInput(key, handler);
    }
    previous = next;
    app.tick();
  };
  render(props);
  return render;
}
