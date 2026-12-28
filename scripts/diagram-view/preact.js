import { h, hydrate, render } from "preact";
import { DiagramView } from "../../packages/components-preact/src/DiagramView.tsx";
export function mount(target, props) {
  hydrate(h(DiagramView, props), target);
  return next => render(h(DiagramView, next), target);
}
