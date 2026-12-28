import { createElement } from "react";
import { hydrateRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import { DiagramView } from "../../packages/components-react/src/DiagramView.tsx";

export function mount(target, props) {
  let root;
  flushSync(() => { root = hydrateRoot(target, createElement(DiagramView, props)); });
  return Object.assign(next => flushSync(() => root.render(createElement(DiagramView, next))), { destroy: () => root.unmount() });
}
