import { createSSRApp, h, shallowRef, nextTick } from "vue";
import { DiagramView } from "../../packages/components-vue/src/DiagramView.ts";
export function mount(target, props) {
  const current = shallowRef(props);
  createSSRApp({ render: () => h(DiagramView, current.value) }).mount(target);
  return next => { current.value = next; return nextTick(); };
}
