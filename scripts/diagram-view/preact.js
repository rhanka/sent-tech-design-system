import { h, hydrate, render } from "preact";
import { DiagramView } from "../../packages/components-preact/src/DiagramView.tsx";
export function mount(target, props) {
  hydrate(h(DiagramView, props), target);
  return Object.assign(next => render(h(DiagramView, next), target), { destroy: () => render(null, target) });
}
