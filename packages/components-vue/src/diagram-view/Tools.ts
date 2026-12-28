import { defineComponent, h } from "vue";
import type { ToolPanel } from "@sentropic/diagram-canvas/editor/controller";
import "@sentropic/diagram-canvas/editor/controls.css";
import Input from "../Input.vue";
import Select from "../Select.vue";
import Button from "../Button.vue";

export const Tools = defineComponent((props: { panel: ToolPanel }) => {
  const buttons = (items: ToolPanel["actions"]) => items.map(b =>
    h("span", { key: b.id, "data-action": b.id }, [h(Button, { variant: b.variant, disabled: b.disabled, onClick: b.run }, () => b.label)]));
  return () => {
    const { panel } = props;
    return h("section", { class: "st-diagramView-panel", "aria-label": panel.label, onKeydown: panel.key }, [
      h("div", { class: "st-diagramView-tools" }, [...buttons(panel.toolbar), h("span", { role: "status" }, panel.status)]),
      panel.refusal && h("div", { role: "alert" }, panel.refusal),
      h("div", { class: "st-diagramView-fields" }, panel.fields.map(f => {
        const attrs = { label: f.label, modelValue: f.value, "onUpdate:modelValue": f.set };
        return h("div", { key: f.id, "data-field": f.id }, [f.options ? h(Select, { ...attrs, options: f.options }) : h(Input, attrs)]);
      })),
      panel.hint && h("div", panel.hint),
      panel.actions.length > 0 && h("div", { class: "st-diagramView-tools" }, buttons(panel.actions)),
    ]);
  };
}, { name: "DiagramViewTools", props: ["panel"] });
