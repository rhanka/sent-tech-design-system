import { createSSRApp, h, shallowRef, nextTick } from "vue";
import { DiagramView } from "../../packages/components-vue/src/DiagramView.ts";
export function mount(target, props) {
  const current = shallowRef(props);
  const app = createSSRApp({ render: () => h(DiagramView, current.value) });
  app.mount(target);
  return Object.assign(next => { current.value = next; return nextTick(); }, { destroy: () => app.unmount() });
}
