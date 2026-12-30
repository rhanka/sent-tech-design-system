import { createApp, h, nextTick, ref } from "vue";
import * as ds from "@sentropic/design-system-vue";
import "@sentropic/design-system-vue/styles.css";
import { alignmentTree } from "./alignment-vdom.mjs";

export function mountVueAlignment(target) {
  createApp({
    setup() {
      const active = ref("");
      const messages = ref([{ id: "1", content: "The session is ready." }]);
      async function updateSession() {
        messages.value = [...messages.value, { id: String(messages.value.length + 1), content: "The session was updated." }];
        await nextTick();
        ds.focusChatThread(target.querySelector('[role="log"]'));
      }
      const component = (type, { tabIndex, ...props }, slots = {}) => h(type, props,
        Object.fromEntries(Object.entries(slots).map(([name, content]) => [name, () => content])));
      return () => alignmentTree({ h, component, ds, active: active.value, show: value => active.value = value, messages: messages.value, updateSession });
    },
  }).mount(target);
}
